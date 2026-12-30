package com.tsuki.downloads

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.URI

data class DownloadJob(
  val id: String,
  var malId: Int,
  var episode: Int,
  var type: String,
  var animeTitle: String,
  var episodeTitle: String?,
  var poster: String?,
  var maxHeight: Int,
  var status: String,
  var done: Int = 0,
  var total: Int = 0,
  var bytes: Long = 0,
  var height: Int = 0,
  var variantUrl: String? = null,
  var file: String? = null,
  var subtitleFile: String? = null,
  var error: String? = null,
  var speed: Long = 0,
  var etaSeconds: Long = 0,
  var at: Long = System.currentTimeMillis(),
  var updatedAt: Long = System.currentTimeMillis(),
  var order: Int = 0
)

class DownloadStore private constructor(context: Context) {
  private val root = File(context.filesDir, "tsuki-downloads")
  private val jobsDir = File(root, "jobs")

  init {
    if (!jobsDir.exists()) jobsDir.mkdirs()
  }

  fun partFile(id: String) = File(root, "$id.ts.part")
  fun finalFile(id: String) = File(root, "$id.ts")
  fun subtitleFile(id: String) = File(root, "$id.vtt")
  fun cachedPlaylist(id: String) = File(root, "$id.m3u8")

  @Synchronized
  fun sync(payload: String) {
    val input = JSONObject(payload)
    val items = input.getJSONArray("items")
    val seen = mutableSetOf<String>()
    for (index in 0 until items.length()) {
      val item = items.getJSONObject(index)
      val id = item.getString("id")
      if (!validId(id) || !seen.add(id)) continue
      val existing = read(id)
      val job = existing ?: jobFromJson(item, index)
      if (existing != null) updateFromJson(job, item, index)
      write(job)
    }

    val removed = input.optJSONArray("removed") ?: JSONArray()
    for (index in 0 until removed.length()) {
      val id = removed.optString(index)
      if (validId(id)) jobFile(id).delete()
    }

    val orderedIds = mutableListOf<String>()
    for (index in 0 until items.length()) {
      val id = items.getJSONObject(index).optString("id")
      if (id.isNotBlank() && jobFile(id).exists()) orderedIds.add(id)
    }
    all().filter { it.id !in orderedIds }.sortedBy { it.order }.forEach { orderedIds.add(it.id) }
    val queueFile = File(jobsDir, "queue.json")
    val temp = File(jobsDir, "queue.tmp")
    temp.writeText(JSONArray(orderedIds).toString())
    if (!temp.renameTo(queueFile)) {
      queueFile.delete()
      temp.renameTo(queueFile)
    }
  }

  @Synchronized
  fun remove(id: String) {
    if (validId(id)) jobFile(id).delete()
  }

  @Synchronized
  fun get(id: String): DownloadJob? = read(id)

  @Synchronized
  fun next(): DownloadJob? = all().firstOrNull { it.status == "queued" || it.status == "running" }

  @Synchronized
  fun all(): List<DownloadJob> {
    val order = mutableMapOf<String, Int>()
    val queueFile = File(jobsDir, "queue.json")
    if (queueFile.exists()) {
      runCatching {
        val array = JSONArray(queueFile.readText())
        for (index in 0 until array.length()) order[array.getString(index)] = index
      }
    }
    return jobsDir.listFiles()
      ?.filter { it.name.endsWith(".json") && it.name != "queue.json" }
      ?.mapNotNull { read(it.name.removeSuffix(".json")) }
      ?.sortedWith(compareBy<DownloadJob> { order[it.id] ?: Int.MAX_VALUE }.thenBy { it.order }.thenBy { it.at })
      .orEmpty()
  }

  @Synchronized
  fun save(job: DownloadJob) {
    job.updatedAt = System.currentTimeMillis()
    write(job)
  }

  @Synchronized
  fun markRunning(id: String): DownloadJob? {
    val job = read(id) ?: return null
    if (job.status == "queued" || job.status == "running") {
      job.status = "running"
      job.error = null
      write(job)
    }
    return job
  }

  @Synchronized
  fun progress(id: String, done: Int, total: Int, bytes: Long, height: Int, variantUrl: String, speed: Long, etaSeconds: Long): String? {
    val job = read(id) ?: return null
    if (job.status != "running" && job.status != "queued") return job.status
    job.done = done
    job.total = total
    job.bytes = bytes
    job.height = height
    job.variantUrl = variantUrl
    job.speed = speed
    job.etaSeconds = etaSeconds
    write(job)
    return job.status
  }

  @Synchronized
  fun complete(id: String, file: String, subtitleFile: String?, bytes: Long, segments: Int, height: Int) {
    val job = read(id) ?: return
    job.status = "done"
    job.file = file
    job.subtitleFile = subtitleFile
    job.bytes = bytes
    job.done = segments
    job.total = segments
    job.height = height
    job.speed = 0
    job.etaSeconds = 0
    job.error = null
    job.at = System.currentTimeMillis()
    write(job)
  }

  @Synchronized
  fun fail(id: String, message: String, retry: Boolean) {
    val job = read(id) ?: return
    if (job.status == "paused" || job.status == "done") return
    job.status = if (retry) "queued" else "error"
    job.error = message
    job.speed = 0
    job.etaSeconds = 0
    write(job)
  }

  @Synchronized
  fun statesJson(): String {
    val array = JSONArray()
    all().forEach { array.put(it.toPublicJson()) }
    return array.toString()
  }

  private fun jobFromJson(item: JSONObject, index: Int) = DownloadJob(
    id = item.getString("id"),
    malId = item.getInt("malId"),
    episode = item.getInt("episode"),
    type = item.getString("type"),
    animeTitle = item.getString("animeTitle"),
    episodeTitle = nullableString(item, "episodeTitle"),
    poster = nullableString(item, "poster"),
    maxHeight = item.optInt("maxHeight", 720),
    status = item.getString("status"),
    done = item.optInt("done"),
    total = item.optInt("total"),
    bytes = item.optLong("bytes"),
    height = item.optInt("height"),
    variantUrl = nullableString(item, "variantUrl"),
    file = nativePath(nullableString(item, "file")),
    subtitleFile = nativePath(nullableString(item, "subtitleFile")),
    error = nullableString(item, "error"),
    at = item.optLong("at", System.currentTimeMillis()),
    order = index
  )

  private fun updateFromJson(job: DownloadJob, item: JSONObject, index: Int) {
    job.malId = item.getInt("malId")
    job.episode = item.getInt("episode")
    job.type = item.getString("type")
    job.animeTitle = item.getString("animeTitle")
    job.episodeTitle = nullableString(item, "episodeTitle")
    job.poster = nullableString(item, "poster")
    job.maxHeight = item.optInt("maxHeight", job.maxHeight)
    job.order = index
    val desired = item.getString("status")
    when (desired) {
      "paused" -> if (job.status != "done") {
        job.status = "paused"
        job.speed = 0
        job.etaSeconds = 0
      }
      "error" -> {
        job.status = "error"
        job.error = nullableString(item, "error") ?: "Download failed."
        job.speed = 0
        job.etaSeconds = 0
      }
      "queued" -> when (job.status) {
        "paused", "error" -> {
          job.status = "queued"
          job.error = null
          job.speed = 0
          job.etaSeconds = 0
          if (item.optInt("done") == 0) {
            job.done = 0
            job.total = 0
            job.bytes = 0
            job.height = 0
            job.variantUrl = null
          }
        }
      }
      "done" -> {
        val path = nativePath(nullableString(item, "file"))
        if (path != null && File(path).length() > 0) {
          job.status = "done"
          job.file = path
          job.subtitleFile = nativePath(nullableString(item, "subtitleFile"))
          job.error = null
        }
      }
    }
  }

  private fun read(id: String): DownloadJob? {
    val file = jobFile(id)
    if (!file.exists()) return null
    return runCatching {
      val json = JSONObject(file.readText())
      DownloadJob(
        id = json.getString("id"),
        malId = json.getInt("malId"),
        episode = json.getInt("episode"),
        type = json.getString("type"),
        animeTitle = json.getString("animeTitle"),
        episodeTitle = nullableString(json, "episodeTitle"),
        poster = nullableString(json, "poster"),
        maxHeight = json.optInt("maxHeight", 720),
        status = json.getString("status"),
        done = json.optInt("done"),
        total = json.optInt("total"),
        bytes = json.optLong("bytes"),
        height = json.optInt("height"),
        variantUrl = nullableString(json, "variantUrl"),
        file = nullableString(json, "file"),
        subtitleFile = nullableString(json, "subtitleFile"),
        error = nullableString(json, "error"),
        speed = json.optLong("speed"),
        etaSeconds = json.optLong("etaSeconds"),
        at = json.optLong("at"),
        updatedAt = json.optLong("updatedAt"),
        order = json.optInt("order")
      )
    }.getOrNull()
  }

  private fun write(job: DownloadJob) {
    val target = jobFile(job.id)
    val temp = File(target.parentFile, "${target.name}.tmp")
    temp.writeText(job.toJson().toString())
    if (!temp.renameTo(target)) {
      target.delete()
      temp.renameTo(target)
    }
  }

  private fun DownloadJob.toJson() = JSONObject().apply {
    put("id", id)
    put("malId", malId)
    put("episode", episode)
    put("type", type)
    put("animeTitle", animeTitle)
    put("episodeTitle", episodeTitle ?: JSONObject.NULL)
    put("poster", poster ?: JSONObject.NULL)
    put("maxHeight", maxHeight)
    put("status", status)
    put("done", done)
    put("total", total)
    put("bytes", bytes)
    put("height", height)
    put("variantUrl", variantUrl ?: JSONObject.NULL)
    put("file", file ?: JSONObject.NULL)
    put("subtitleFile", subtitleFile ?: JSONObject.NULL)
    put("error", error ?: JSONObject.NULL)
    put("speed", speed)
    put("etaSeconds", etaSeconds)
    put("at", at)
    put("updatedAt", updatedAt)
    put("order", order)
  }

  private fun DownloadJob.toPublicJson() = toJson().apply {
    put("file", file?.let { Uri.fromFile(File(it)).toString() } ?: JSONObject.NULL)
    put("subtitleFile", subtitleFile?.let { Uri.fromFile(File(it)).toString() } ?: JSONObject.NULL)
  }

  private fun jobFile(id: String) = File(jobsDir, "$id.json")
  private fun validId(id: String) = Regex("^\\d+-\\d+-(sub|dub)$").matches(id)
  private fun nullableString(json: JSONObject, key: String): String? = if (json.isNull(key)) null else json.optString(key).takeIf { it.isNotBlank() }
  private fun nativePath(path: String?): String? = path?.let {
    when {
      it.startsWith("file://") -> runCatching { URI(it).path }.getOrNull()
      else -> it
    }
  }

  companion object {
    @Volatile
    private var instance: DownloadStore? = null

    fun get(context: Context): DownloadStore {
      val existing = instance
      if (existing != null) return existing
      return synchronized(this) {
        instance ?: DownloadStore(context.applicationContext).also { instance = it }
      }
    }
  }
}
