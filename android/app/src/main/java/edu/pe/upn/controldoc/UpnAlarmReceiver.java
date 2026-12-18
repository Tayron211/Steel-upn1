package edu.pe.upn.controldoc;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.util.Log;
import androidx.core.app.NotificationCompat;

/**
 * Receptor de Alarmas Nativas UPN activado por AlarmManager (AlarmClock / AllowWhileIdle).
 * Despierta el dispositivo y muestra la notificación con sonido y vibración
 * incluso si la aplicación está completamente cerrada o en segundo plano,
 * siempre y cuando la sesión del usuario siga activa.
 */
public class UpnAlarmReceiver extends BroadcastReceiver {
    private static final String TAG = "UpnAlarmReceiver";
    public static final String CHANNEL_ID = "upn_rondas_urgente_v2";
    public static final String PREFS_NAME = "upn_session_prefs";
    public static final String KEY_SESSION_ACTIVE = "is_session_active";
    public static final String KEY_SESSION_USER = "active_username";
    public static final String KEY_ALARM_IDS = "scheduled_alarm_ids";
    public static final String KEY_SAVED_ALARMS_JSON = "saved_alarms_json";

    /**
     * Crea el canal de notificaciones de alta prioridad con sonido nativo del sistema.
     */
    public static void ensureNotificationChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (notificationManager == null) return;

        NotificationChannel channel = notificationManager.getNotificationChannel(CHANNEL_ID);
        if (channel == null) {
            Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            channel = new NotificationChannel(
                CHANNEL_ID,
                "Alarmas y Rondas Docentes UPN",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Avisos prioritarios 15 min antes y a mitad de cada ronda docente");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 400, 200, 400});
            channel.enableLights(true);
            channel.setLightColor(0xFFFDBA30);
            channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            channel.setBypassDnd(true);
            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build();
            channel.setSound(soundUri, audioAttributes);
            notificationManager.createNotificationChannel(channel);
        }
    }

    /**
     * Programa una alarma nativa en AlarmManager resistente al modo Doze y cierre de app,
     * con cadena de respaldo automática (setAlarmClock -> setExactAndAllowWhileIdle -> setAndAllowWhileIdle).
     */
    public static boolean scheduleAlarmInOs(
        Context context,
        int notifId,
        String title,
        String body,
        String username,
        long triggerAtMillis
    ) {
        if (context == null || triggerAtMillis <= System.currentTimeMillis()) return false;
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return false;

        try {
            Intent intent = new Intent(context, UpnAlarmReceiver.class);
            intent.setAction("edu.pe.upn.controldoc.ALARM_" + notifId);
            intent.putExtra("notif_id", notifId);
            intent.putExtra("notif_title", title);
            intent.putExtra("notif_body", body);
            intent.putExtra("notif_username", username != null ? username : "");

            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }

            PendingIntent pendingIntent = PendingIntent.getBroadcast(
                context,
                notifId,
                intent,
                flags
            );

            boolean scheduled = false;
            boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms();

            if (canExact && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                try {
                    Intent showIntent = new Intent(context, MainActivity.class);
                    showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                    PendingIntent showPendingIntent = PendingIntent.getActivity(
                        context,
                        notifId,
                        showIntent,
                        flags
                    );
                    AlarmManager.AlarmClockInfo clockInfo = new AlarmManager.AlarmClockInfo(triggerAtMillis, showPendingIntent);
                    alarmManager.setAlarmClock(clockInfo, pendingIntent);
                    scheduled = true;
                } catch (SecurityException se) {
                    Log.w(TAG, "setAlarmClock bloqueado por sistema, probando setExactAndAllowWhileIdle", se);
                } catch (Exception ex) {
                    Log.w(TAG, "Error en setAlarmClock, probando respaldo", ex);
                }
            }

            if (!scheduled && canExact && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
                    scheduled = true;
                } catch (SecurityException se) {
                    Log.w(TAG, "setExactAndAllowWhileIdle bloqueado, usando setAndAllowWhileIdle", se);
                }
            }

            if (!scheduled) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
                } else {
                    alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
                }
                scheduled = true;
            }

            Log.d(TAG, "Alarma nativa programada ID " + notifId + " para: " + triggerAtMillis);
            return scheduled;
        } catch (Exception e) {
            Log.e(TAG, "Error programando alarma nativa ID " + notifId, e);
            return false;
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;

        // Verificar en SharedPreferences nativo si la sesión sigue iniciada y corresponde al mismo usuario
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean isSessionActive = prefs.getBoolean(KEY_SESSION_ACTIVE, false);
        String activeUser = prefs.getString(KEY_SESSION_USER, "");
        String notifUser = intent.getStringExtra("notif_username");

        if (!isSessionActive) {
            Log.d(TAG, "Sesión cerrada en Android: alarma ignorada y descartada.");
            return;
        }
        if (notifUser != null && !notifUser.isEmpty() && !activeUser.isEmpty() && !notifUser.equalsIgnoreCase(activeUser)) {
            Log.d(TAG, "Alarma pertenece a otro usuario (" + notifUser + " vs " + activeUser + "): descartada.");
            return;
        }

        Log.d(TAG, "Alarma recibida con la app en segundo plano o cerrada");

        PowerManager powerManager = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        if (powerManager != null) {
            try {
                wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "UPNControlDoc:AlarmWakeLock");
                wakeLock.acquire(10000); // 10 segundos máx para procesar
            } catch (Exception ignored) {}
        }

        try {
            int notifId = intent.getIntExtra("notif_id", 9999);
            String title = intent.getStringExtra("notif_title");
            String body = intent.getStringExtra("notif_body");

            if (title == null || title.isEmpty()) {
                title = "🔔 UPN Control Docente";
            }
            if (body == null || body.isEmpty()) {
                body = "Alerta de ronda docente o inicio de turno.";
            }

            NotificationManager notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (notificationManager == null) return;

            ensureNotificationChannel(context);

            Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);

            // Intent para abrir MainActivity al presionar la notificación
            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            launchIntent.putExtra("from_notification", true);
            launchIntent.putExtra("notif_id", notifId);

            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }

            PendingIntent contentPendingIntent = PendingIntent.getActivity(
                context,
                notifId,
                launchIntent,
                flags
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_notify)
                .setColor(0xFFFDBA30)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setDefaults(NotificationCompat.DEFAULT_LIGHTS)
                .setSound(soundUri)
                .setVibrate(new long[]{0, 400, 200, 400})
                .setAutoCancel(true)
                .setContentIntent(contentPendingIntent);

            notificationManager.notify(notifId, builder.build());
            Log.d(TAG, "Notificación disparada con éxito ID: " + notifId);

        } catch (Exception e) {
            Log.e(TAG, "Error procesando alarma en segundo plano", e);
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try { wakeLock.release(); } catch (Exception ignored) {}
            }
        }
    }
}
