package edu.pe.upn.controldoc;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Restaura automáticamente todas las alarmas programadas del usuario logueado
 * tras reinicio del teléfono, actualización del APK, cambio de hora/zona horaria
 * o concesión del permiso de alarmas exactas — sin necesidad de abrir la app.
 */
public class UpnBootReceiver extends BroadcastReceiver {
    private static final String TAG = "UpnBootReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        Log.d(TAG, "Evento de sistema recibido: " + action);

        try {
            SharedPreferences prefs = context.getSharedPreferences(
                UpnAlarmReceiver.PREFS_NAME,
                Context.MODE_PRIVATE
            );
            boolean isSessionActive = prefs.getBoolean(UpnAlarmReceiver.KEY_SESSION_ACTIVE, false);
            if (!isSessionActive) {
                Log.d(TAG, "Sesión no activa: no se restauran alarmas.");
                return;
            }

            String activeUser = prefs.getString(UpnAlarmReceiver.KEY_SESSION_USER, "");
            String savedJson = prefs.getString(UpnAlarmReceiver.KEY_SAVED_ALARMS_JSON, "[]");
            if (savedJson == null || savedJson.isEmpty()) return;

            JSONArray arr = new JSONArray(savedJson);
            long now = System.currentTimeMillis();
            int restored = 0;

            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                int id = item.optInt("id", -1);
                String title = item.optString("title", "🔔 UPN Control Docente");
                String body = item.optString("body", "Alerta de ronda docente");
                String username = item.optString("username", activeUser);
                long timestamp = item.optLong("timestamp", 0L);

                if (id < 0 || timestamp <= now) continue;
                if (username != null && !username.isEmpty() && !activeUser.isEmpty()
                    && !username.equalsIgnoreCase(activeUser)) {
                    continue;
                }

                if (UpnAlarmReceiver.scheduleAlarmInOs(context, id, title, body, username, timestamp)) {
                    restored++;
                }
            }

            Log.d(TAG, "Alarmas restauradas tras " + action + ": " + restored);
        } catch (Exception e) {
            Log.e(TAG, "Error restaurando alarmas en UpnBootReceiver", e);
        }
    }
}
