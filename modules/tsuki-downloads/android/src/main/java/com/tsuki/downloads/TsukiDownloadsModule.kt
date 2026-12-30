package com.tsuki.downloads

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit

class TsukiDownloadsModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("TsukiDownloads")

    AsyncFunction("syncJobs") { payload: String, wifiOnly: Boolean ->
      val store = DownloadStore.get(context)
      store.sync(payload)
      schedule(context, wifiOnly, store.next() != null)
      store.statesJson()
    }

    Function("getStates") {
      DownloadStore.get(context).statesJson()
    }

    Function("removeJob") { id: String ->
      DownloadStore.get(context).remove(id)
    }
  }

  private fun schedule(context: Context, wifiOnly: Boolean, hasWork: Boolean) {
    if (!hasWork) return
    val manager = WorkManager.getInstance(context)
    val existing = manager.getWorkInfosForUniqueWork(TsukiDownloadWorker.WORK_NAME).get()
    if (existing.any { !it.state.isFinished }) return
    val network = if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED
    val request = OneTimeWorkRequestBuilder<TsukiDownloadWorker>()
      .setConstraints(Constraints.Builder().setRequiredNetworkType(network).build())
      .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
      .addTag("tsuki-download")
      .build()
    manager.enqueueUniqueWork(TsukiDownloadWorker.WORK_NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
  }
}
