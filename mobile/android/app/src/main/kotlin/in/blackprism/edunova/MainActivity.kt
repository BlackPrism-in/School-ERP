package `in`.blackprism.edunova

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // The server sends every alert to this channel (api/src/lib/fcm.ts).
        // High importance makes an absence alert appear on screen at once.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel("school", "School", NotificationManager.IMPORTANCE_HIGH),
            )
        }
    }
}
