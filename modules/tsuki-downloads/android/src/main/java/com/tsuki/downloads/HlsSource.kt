package com.tsuki.downloads

import android.util.Base64
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

private const val ZOKO_BASE = "https://zokoanime.video"
private const val XOR_KEY = "otaku-embed-v1"
private const val USER_AGENT = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
private val CDN_HEADERS = mapOf(
  "User-Agent" to USER_AGENT,
  "Referer" to "$ZOKO_BASE/",
  "Origin" to ZOKO_BASE
)

class PermanentDownloadException(message: String) : IOException(message)
class RateLimitException : IOException("The source is rate limiting downloads")

data class SubtitleTrack(val lang: String, val label: String, val default: Boolean, val url: String)
data class ResolvedSource(val m3u8: String, val subtitles: List<SubtitleTrack>)
data class HlsVariant(val url: String, val height: Int, val bandwidth: Int, val encrypted: Boolean)
data class HlsMedia(val segments: List<String>, val encrypted: Boolean)

object HlsSource {
  fun resolve(malId: Int, episode: Int, type: String): ResolvedSource {
    return try {
      resolveOnce(malId, episode, type)
    } catch (primary: Exception) {
      val fallback = if (type == "sub") "dub" else "sub"
      try {
        resolveOnce(malId, episode, fallback)
      } catch (fallbackError: Exception) {
        if (primary is PermanentDownloadException) throw primary
        if (fallbackError is PermanentDownloadException) throw fallbackError
        throw primary
      }
    }
  }

  fun variants(playlistUrl: String): List<HlsVariant> {
    val text = fetchText(playlistUrl)
    val lines = text.lineSequence().map { it.trim() }.toList()
    val variants = mutableListOf<HlsVariant>()
    for (index in lines.indices) {
      if (!lines[index].startsWith("#EXT-X-STREAM-INF")) continue
      val uri = lines.drop(index + 1).firstOrNull { it.isNotBlank() && !it.startsWith("#") } ?: continue
      val bandwidth = Regex("BANDWIDTH=(\\d+)").find(lines[index])?.groupValues?.get(1)?.toIntOrNull() ?: 0
      val height = Regex("RESOLUTION=\\d+x(\\d+)").find(lines[index])?.groupValues?.get(1)?.toIntOrNull() ?: 0
      variants.add(HlsVariant(absoluteUrl(uri, playlistUrl), height, bandwidth, false))
    }
    if (variants.isEmpty()) {
      variants.add(HlsVariant(playlistUrl, 0, 0, isEncrypted(lines)))
    }
    return variants.sortedWith(compareByDescending<HlsVariant> { it.height }.thenByDescending { it.bandwidth })
  }

  fun chooseVariant(variants: List<HlsVariant>, maxHeight: Int, resumeUrl: String?): HlsVariant {
    val usable = variants.filter { !it.encrypted }
    if (usable.isEmpty()) throw PermanentDownloadException("Every rendition is DRM-protected and cannot be saved offline.")
    resumeUrl?.let { url -> usable.firstOrNull { it.url == url }?.let { return it } }
    return usable.filter { it.height in 1..maxHeight }.maxByOrNull { it.height * 1_000_000L + it.bandwidth }
      ?: usable.minByOrNull { it.height * 1_000_000L + it.bandwidth }
      ?: throw PermanentDownloadException("No playable rendition was found.")
  }

  fun media(variantUrl: String): HlsMedia {
    val text = fetchText(variantUrl)
    val lines = text.lineSequence().map { it.trim() }.toList()
    val segments = lines.filter { it.isNotBlank() && !it.startsWith("#") }.map { absoluteUrl(it, variantUrl) }
    val encrypted = isEncrypted(lines)
    if (encrypted) throw PermanentDownloadException("This episode is encrypted and cannot be saved offline.")
    if (segments.isEmpty()) throw PermanentDownloadException("The source returned an empty playlist.")
    return HlsMedia(segments, false)
  }

  fun fetchSegment(url: String): ByteArray = fetchBytes(url, CDN_HEADERS, timeoutMs = 30_000, retries = 2)

  fun fetchSubtitle(url: String): String = fetchText(url, CDN_HEADERS, timeoutMs = 15_000, retries = 1)

  private fun resolveOnce(malId: Int, episode: Int, type: String): ResolvedSource {
    val embedUrl = "$ZOKO_BASE/stream/mal/$malId/$episode/$type"
    val html = fetchText(
      embedUrl,
      mapOf("User-Agent" to USER_AGENT, "Accept-Language" to "en-US,en;q=0.9"),
      timeoutMs = 18_000,
      retries = 1
    )
    val blob = Regex("window\\.__P\\s*=\\s*\"([^\"]+)\"").find(html)?.groupValues?.get(1)
      ?: throw PermanentDownloadException("This episode has no playable stream yet.")
    val decoded = decodeConfig(blob)
    val m3u8 = decoded.optString("src").takeIf { it.isNotBlank() }?.let { absoluteUrl(it, ZOKO_BASE) }
      ?: throw PermanentDownloadException("The source returned an invalid playlist.")
    if (!Regex("\\.m3u8(?:$|[?#])", RegexOption.IGNORE_CASE).containsMatchIn(m3u8)) {
      throw PermanentDownloadException("The source returned an invalid playlist.")
    }
    val subtitles = mutableListOf<SubtitleTrack>()
    val tracks = decoded.optJSONArray("subtitles") ?: JSONArray()
    for (index in 0 until tracks.length()) {
      val track = tracks.optJSONObject(index) ?: continue
      val url = track.optString("src").takeIf { it.isNotBlank() }?.let { absoluteUrl(it, ZOKO_BASE) } ?: continue
      val lang = track.optString("lang")
      val default = track.optBoolean("default")
      if (!default && lang.equals("unknown", ignoreCase = true)) continue
      subtitles.add(SubtitleTrack(lang, track.optString("label").ifBlank { lang.ifBlank { "Unknown" } }, default, url))
    }
    return ResolvedSource(m3u8, subtitles)
  }

  private fun decodeConfig(blob: String): JSONObject {
    val bytes = try {
      Base64.decode(blob, Base64.DEFAULT)
    } catch (error: IllegalArgumentException) {
      throw PermanentDownloadException("The source returned an invalid player configuration.")
    }
    val plain = ByteArray(bytes.size)
    for (index in bytes.indices) plain[index] = (bytes[index].toInt() xor XOR_KEY[index % XOR_KEY.length].code).toByte()
    return try {
      JSONObject(String(plain, Charsets.UTF_8))
    } catch (error: JSONException) {
      throw PermanentDownloadException("The source returned an invalid player configuration.")
    }
  }

  private fun isEncrypted(lines: List<String>) = lines.any { it.startsWith("#EXT-X-KEY:") && !it.contains("METHOD=NONE") }

  private fun absoluteUrl(value: String, base: String): String {
    val url = runCatching { URL(URL(base), value) }.getOrNull() ?: throw PermanentDownloadException("The source returned an invalid URL.")
    if (url.protocol != "https" && url.protocol != "http") throw PermanentDownloadException("The source returned an unsupported URL.")
    return url.toString()
  }

  private fun fetchText(
    url: String,
    headers: Map<String, String> = CDN_HEADERS,
    timeoutMs: Int = 20_000,
    retries: Int = 2
  ): String = String(fetchBytes(url, headers, timeoutMs, retries), Charsets.UTF_8)

  private fun fetchBytes(url: String, headers: Map<String, String>, timeoutMs: Int, retries: Int): ByteArray {
    var lastError: IOException? = null
    for (attempt in 0..retries) {
      var connection: HttpURLConnection? = null
      try {
        connection = URL(url).openConnection() as HttpURLConnection
        connection.connectTimeout = timeoutMs
        connection.readTimeout = timeoutMs
        connection.instanceFollowRedirects = true
        connection.setRequestProperty("Accept-Encoding", "identity")
        headers.forEach { (key, value) -> connection.setRequestProperty(key, value) }
        val code = connection.responseCode
        if (code == 429) {
          lastError = RateLimitException()
        } else if (code in 400..499 && code != 408) {
          throw PermanentDownloadException("The source rejected the request ($code).")
        } else if (code !in 200..299) {
          lastError = IOException("The source is unavailable ($code).")
        } else {
          val body = connection.inputStream.use { input ->
            ByteArrayOutputStream().also { output -> input.copyTo(output) }.toByteArray()
          }
          if (body.isEmpty()) throw PermanentDownloadException("A downloaded segment came back empty.")
          return body
        }
      } catch (error: IOException) {
        if (error is PermanentDownloadException || error is RateLimitException) throw error
        lastError = error
      } finally {
        connection?.disconnect()
      }
      if (attempt < retries) {
        try {
          Thread.sleep(700L * (attempt + 1))
        } catch (error: InterruptedException) {
          throw IOException("Download interrupted", error)
        }
      }
    }
    throw lastError ?: IOException("Network request failed")
  }
}
