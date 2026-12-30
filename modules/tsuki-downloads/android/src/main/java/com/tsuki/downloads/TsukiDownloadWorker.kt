package com.tsuki.downloads

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import java.io.IOException
import java.io.RandomAccessFile
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive

class TsukiDownloadWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  private val store = DownloadStore.get(applicationContext)

  override suspend fun doWork(): Result {
    val first = store.next() ?: return Result.success()
    ensureChannel(applicationContext)
    updateForeground(first)

    while (true) {
      currentCoroutineContext().ensureActive()
      val candidate = store.next() ?: return Result.success()
      val job = store.markRunning(candidate.id) ?: continue
      if (job.status != "running") continue
      if (store.finalFile(job.id).parentFile?.usableSpace ?: 0L < MIN_FREE_SPACE) {
        store.fail(job.id, "Not enough free space to keep downloading.", retry = false)
        continue
      }
      updateForeground(job)
      try {
        download(job)
      } catch (error: CancellationException) {
        throw error
      } catch (error: PermanentDownloadException) {
        store.fail(job.id, error.message ?: "This episode cannot be downloaded.", retry = false)
      } catch (error: Exception) {
        val latest = store.get(job.id)
        if (latest == null || latest.status == "paused" || latest.status == "done") continue
        store.fail(job.id, error.message ?: "The network interrupted this download.", retry = true)
        return Result.retry()
      }
    }
  }

  private suspend fun download(job: DownloadJob) {
    val source = HlsSource.resolve(job.malId, job.episode, job.type)
    val chosen = HlsSource.chooseVariant(HlsSource.variants(source.m3u8), job.maxHeight, job.variantUrl)
    val media = HlsSource.media(chosen.url)
    val part = store.partFile(job.id)
    val reusable = job.variantUrl == chosen.url && job.total == media.segments.size && job.done > 0 && job.bytes > 0 && part.length() > 0
    var index = if (reusable) job.done.coerceAtMost(media.segments.size) else 0
    var bytes = if (reusable) job.bytes.coerceAtMost(part.length()) else 0L
    var window = SEGMENT_WINDOW
    var sampleAt = SystemClock.elapsedRealtime()
    var sampleBytes = bytes
    var speed = if (reusable) job.speed else 0L
    var notificationAt = 0L

    RandomAccessFile(part, "rw").use { handle ->
      handle.setLength(bytes)
      handle.seek(bytes)
      val initialStatus = store.progress(job.id, index, media.segments.size, bytes, chosen.height, chosen.url, speed, 0)
      if (initialStatus != "running" && initialStatus != "queued") return

      while (index < media.segments.size) {
        currentCoroutineContext().ensureActive()
        val latest = store.get(job.id)
        if (latest == null || (latest.status != "running" && latest.status != "queued")) return
        if ((store.finalFile(job.id).parentFile?.usableSpace ?: 0L) < SEGMENT_SPACE_FLOOR) {
          throw PermanentDownloadException("Not enough free space to finish this episode.")
        }

        val end = (index + window).coerceAtMost(media.segments.size)
        val offsets = (index until end).toList()
        val batch = try {
          coroutineScope {
            offsets.map { offset ->
              async(Dispatchers.IO) { HlsSource.fetchSegment(media.segments[offset]) }
            }.awaitAll()
          }
        } catch (error: RateLimitException) {
          if (window > 1) {
            window /= 2
            delay(600)
            continue
          }
          throw error
        }

        for (chunk in batch) {
          handle.write(chunk)
          bytes += chunk.size
          index += 1
        }
        handle.fd.sync()
        val now = SystemClock.elapsedRealtime()
        val elapsed = now - sampleAt
        if (elapsed >= 800) {
          val instant = ((bytes - sampleBytes) * 1000 / elapsed).coerceAtLeast(0)
          speed = if (speed == 0L) instant else (speed * 2 + instant) / 3
          sampleAt = now
          sampleBytes = bytes
        }
        val average = if (index > 0) bytes / index else 0L
        val eta = if (speed > 0) ((media.segments.size - index) * average / speed).coerceAtLeast(0) else 0L
        val status = store.progress(job.id, index, media.segments.size, bytes, chosen.height, chosen.url, speed, eta)
        if (status != "running" && status != "queued") return
        if (now - notificationAt >= 1200) {
          updateForeground(store.get(job.id) ?: job)
          notificationAt = now
        }
      }
    }

    val latest = store.get(job.id) ?: return
    if (latest.status != "running" && latest.status != "queued") return
    val final = store.finalFile(job.id)
    if (final.exists() && !final.delete()) throw IOException("The saved episode could not be replaced.")
    if (!part.renameTo(final)) throw IOException("The saved episode could not be finalized.")
    store.cachedPlaylist(job.id).delete()

    var subtitle: String? = null
    val track = source.subtitles.firstOrNull { it.default } ?: source.subtitles.firstOrNull()
    if (track != null) {
      runCatching {
        val path = store.subtitleFile(job.id)
        path.writeText(HlsSource.fetchSubtitle(track.url))
        subtitle = path.absolutePath
      }
    }
    store.complete(job.id, final.absolutePath, subtitle, bytes, media.segments.size, chosen.height)
  }

  private suspend fun updateForeground(job: DownloadJob) {
    val total = job.total
    val percent = if (total > 0) ((job.done * 100) / total).coerceIn(0, 100) else 0
    val detail = buildString {
      append("Episode ${job.episode}")
      if (job.speed > 0) append(" · ${formatSpeed(job.speed)}")
      if (job.etaSeconds > 0) append(" · ${formatEta(job.etaSeconds)} left")
    }
    val launch = applicationContext.packageManager.getLaunchIntentForPackage(applicationContext.packageName)
    val pending = launch?.let {
      PendingIntent.getActivity(applicationContext, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val notification = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle(job.animeTitle)
      .setContentText(detail)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setProgress(100, percent, total == 0)
      .setCategory(Notification.CATEGORY_PROGRESS)
      .apply { pending?.let { setContentIntent(it) } }
      .build()
    val foreground = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      ForegroundInfo(NOTIFICATION_ID, notification)
    }
    setForeground(foreground)
  }

  private fun formatSpeed(bytesPerSecond: Long): String = if (bytesPerSecond >= 1_000_000) {
    String.format(Locale.US, "%.1f MB/s", bytesPerSecond / 1_000_000.0)
  } else {
    String.format(Locale.US, "%.0f KB/s", bytesPerSecond / 1000.0)
  }

  private fun formatEta(seconds: Long): String = when {
    seconds < 60 -> "${seconds}s"
    seconds < 3600 -> "${seconds / 60}m"
    else -> "${seconds / 3600}h ${(seconds % 3600) / 60}m"
  }

  companion object {
    const val WORK_NAME = "tsuki-background-downloads"
    private const val CHANNEL_ID = "tsuki-downloads"
    private const val NOTIFICATION_ID = 4817
    private const val SEGMENT_WINDOW = 4
    private const val MIN_FREE_SPACE = 500L * 1024 * 1024
    private const val SEGMENT_SPACE_FLOOR = 150L * 1024 * 1024

    fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val manager = context.getSystemService(NotificationManager::class.java)
      val channel = NotificationChannel(CHANNEL_ID, "Downloads", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shows progress while episodes download in the background."
        setShowBadge(false)
      }
      manager.createNotificationChannel(channel)
    }
  }
}
