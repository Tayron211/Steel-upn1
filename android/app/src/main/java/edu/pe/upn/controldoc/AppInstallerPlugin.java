package edu.pe.upn.controldoc;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppInstaller")
public class AppInstallerPlugin extends Plugin {

    private static final String TAG = "AppInstaller";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private File lastDownloadedApk = null;

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        Context context = getContext();
        boolean canInstall = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            canInstall = context.getPackageManager().canRequestPackageInstalls();
        }
        JSObject ret = new JSObject();
        ret.put("value", canInstall);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, 
                Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            String packageName = context.getPackageName();
            android.os.PowerManager pm = (android.os.PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(packageName)) {
                try {
                    Intent directIntent = new Intent(
                        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + packageName)
                    );
                    directIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(directIntent);
                } catch (Exception e) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(fallback);
                    } catch (Exception ignored) {}
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        Context context = getContext();
        boolean ignoring = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            android.os.PowerManager pm = (android.os.PowerManager) context.getSystemService(Context.POWER_SERVICE);
            ignoring = pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
        }
        JSObject ret = new JSObject();
        ret.put("value", ignoring);
        call.resolve(ret);
    }

    @PluginMethod
    public void launchInstaller(PluginCall call) {
        File apkFile = lastDownloadedApk;
        if (apkFile == null || !apkFile.exists()) {
            File cacheDir = getContext().getCacheDir();
            apkFile = new File(cacheDir, "control-doc-update.apk");
        }
        if (apkFile != null && apkFile.exists() && apkFile.length() > 0) {
            triggerInstallIntent(apkFile);
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } else {
            call.reject("El archivo de actualización no se encuentra disponible. Por favor, descargue de nuevo.");
        }
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String apkUrl = call.getString("url", "https://control-doc.pages.dev/control-doc.apk");
        Context context = getContext();

        JSObject ret = new JSObject();
        ret.put("started", true);
        call.resolve(ret);

        executor.execute(() -> {
            try {
                // Usar getCacheDir() para evitar bloqueos de Scoped Storage (/Android/data/) en Android 11+
                File cacheDir = context.getCacheDir();
                File destinationFile = new File(cacheDir, "control-doc-update.apk");
                if (destinationFile.exists()) {
                    destinationFile.delete();
                }

                URL url = new URL(apkUrl);
                HttpURLConnection connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                connection.setRequestProperty("User-Agent", "Mozilla/5.0 UPNControlDoc Native");
                connection.connect();

                int fileLength = connection.getContentLength();
                InputStream input = connection.getInputStream();
                FileOutputStream output = new FileOutputStream(destinationFile);

                byte[] data = new byte[8192];
                long total = 0;
                int count;
                long lastNotify = 0;

                while ((count = input.read(data)) != -1) {
                    total += count;
                    output.write(data, 0, count);

                    long now = System.currentTimeMillis();
                    if (now - lastNotify > 200) {
                        lastNotify = now;
                        int percent = fileLength > 0 ? (int) ((total * 100) / fileLength) : 0;
                        JSObject progressObj = new JSObject();
                        progressObj.put("percent", Math.min(99, percent));
                        progressObj.put("bytesDownloaded", total);
                        progressObj.put("totalBytes", fileLength);
                        notifyListeners("downloadProgress", progressObj);
                    }
                }

                output.flush();
                output.close();
                input.close();

                destinationFile.setReadable(true, false);
                lastDownloadedApk = destinationFile;

                // Notificar 100% descarga completada
                JSObject doneObj = new JSObject();
                doneObj.put("percent", 100);
                doneObj.put("completed", true);
                notifyListeners("downloadProgress", doneObj);

                // Lanzar instalador en el hilo principal de la Activity (UI thread)
                triggerInstallIntent(destinationFile);

            } catch (Exception e) {
                Log.e(TAG, "Error durante la descarga o instalación del APK", e);
                JSObject errObj = new JSObject();
                errObj.put("error", e.getMessage());
                notifyListeners("downloadError", errObj);
            }
        });
    }

    public void triggerInstallIntent(File apkFile) {
        Activity activity = getActivity();
        Context context = activity != null ? activity : getContext();

        Runnable task = () -> {
            try {
                if (apkFile == null || !apkFile.exists() || apkFile.length() == 0) {
                    Log.e(TAG, "El archivo APK destino no existe o está vacío.");
                    return;
                }

                // Si Android 8+ requiere permiso para instalar paquetes de esta app
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (!context.getPackageManager().canRequestPackageInstalls()) {
                        Intent settingsIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, 
                            Uri.parse("package:" + context.getPackageName()));
                        settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(settingsIntent);
                        return;
                    }
                }

                Uri fileUri;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    fileUri = FileProvider.getUriForFile(
                        context, 
                        context.getPackageName() + ".fileprovider", 
                        apkFile
                    );
                } else {
                    fileUri = Uri.fromFile(apkFile);
                }

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(fileUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                installIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP);

                // Otorgar permisos de lectura a todos los instaladores registrados (MIUI/Google PackageInstaller)
                List<ResolveInfo> resolveInfos = context.getPackageManager().queryIntentActivities(installIntent, PackageManager.MATCH_DEFAULT_ONLY);
                for (ResolveInfo info : resolveInfos) {
                    if (info.activityInfo != null && info.activityInfo.packageName != null) {
                        context.grantUriPermission(info.activityInfo.packageName, fileUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    }
                }

                context.startActivity(installIntent);
                Log.d(TAG, "Intent de instalación lanzado exitosamente con URI: " + fileUri);

            } catch (Exception ex) {
                Log.e(TAG, "Fallo al lanzar el Intent de instalación:", ex);
            }
        };

        if (activity != null) {
            activity.runOnUiThread(task);
        } else {
            task.run();
        }
    }

    private static final String PREFS_NAME = UpnAlarmReceiver.PREFS_NAME;
    private static final String KEY_SESSION_ACTIVE = UpnAlarmReceiver.KEY_SESSION_ACTIVE;
    private static final String KEY_SESSION_USER = UpnAlarmReceiver.KEY_SESSION_USER;
    private static final String KEY_ALARM_IDS = UpnAlarmReceiver.KEY_ALARM_IDS;
    private static final String KEY_SAVED_ALARMS_JSON = UpnAlarmReceiver.KEY_SAVED_ALARMS_JSON;

    private boolean doScheduleExactAlarm(int notifId, String title, String body, String username, long triggerAtMillis) {
        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_SESSION_ACTIVE, false)) {
            Log.d(TAG, "Sesión no activa: se omite programación de alarma ID " + notifId);
            return false;
        }
        String activeUser = prefs.getString(KEY_SESSION_USER, "");
        if (username != null && !username.isEmpty() && !activeUser.isEmpty() && !username.equalsIgnoreCase(activeUser)) {
            Log.d(TAG, "Usuario distinto al activo: se omite alarma ID " + notifId);
            return false;
        }

        UpnAlarmReceiver.ensureNotificationChannel(context);
        String effectiveUser = (username != null && !username.isEmpty()) ? username : activeUser;
        boolean ok = UpnAlarmReceiver.scheduleAlarmInOs(context, notifId, title, body, effectiveUser, triggerAtMillis);
        if (ok) {
            Set<String> ids = new HashSet<>(prefs.getStringSet(KEY_ALARM_IDS, new HashSet<>()));
            ids.add(String.valueOf(notifId));
            prefs.edit().putStringSet(KEY_ALARM_IDS, ids).apply();
        }
        return ok;
    }

    @PluginMethod
    public void replaceScheduledAlarms(PluginCall call) {
        Context context = getContext();
        String username = call.getString("username", "");
        JSArray alarmsArr = call.getArray("alarms");

        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String cleanUser = username != null ? username.trim().toLowerCase() : "";

            // 1. Mantener sesión nativa SIEMPRE activa antes de tocar alarmas
            SharedPreferences.Editor sessionEditor = prefs.edit().putBoolean(KEY_SESSION_ACTIVE, true);
            if (!cleanUser.isEmpty()) {
                sessionEditor.putString(KEY_SESSION_USER, cleanUser);
            }
            sessionEditor.commit();

            // 2. Asegurar canal de notificaciones nativo v2
            UpnAlarmReceiver.ensureNotificationChannel(context);

            // 3. Cancelar únicamente los PendingIntents anteriores sin borrar notificaciones ya entregadas
            performCancelAllAlarms(context, false);

            // 4. Programar en lote todas las alarmas futuras y persistirlas para restauración tras reinicio/actualización
            Set<String> newIds = new HashSet<>();
            JSONArray persisted = new JSONArray();
            long now = System.currentTimeMillis();
            int scheduledCount = 0;

            if (alarmsArr != null) {
                for (int i = 0; i < alarmsArr.length(); i++) {
                    JSONObject obj = alarmsArr.optJSONObject(i);
                    if (obj == null) continue;
                    int id = obj.optInt("id", -1);
                    String title = obj.optString("title", "🔔 UPN Control Docente");
                    String body = obj.optString("body", "Alerta de ronda docente");
                    long timestamp = obj.optLong("timestamp", 0L);

                    if (id < 0 || timestamp <= now) continue;

                    if (UpnAlarmReceiver.scheduleAlarmInOs(context, id, title, body, cleanUser, timestamp)) {
                        newIds.add(String.valueOf(id));
                        JSONObject saved = new JSONObject();
                        saved.put("id", id);
                        saved.put("title", title);
                        saved.put("body", body);
                        saved.put("username", cleanUser);
                        saved.put("timestamp", timestamp);
                        persisted.put(saved);
                        scheduledCount++;
                    }
                }
            }

            prefs.edit()
                .putStringSet(KEY_ALARM_IDS, newIds)
                .putString(KEY_SAVED_ALARMS_JSON, persisted.toString())
                .commit();

            Log.d(TAG, "replaceScheduledAlarms completado: " + scheduledCount + " alarmas activas para " + cleanUser);

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("scheduled", scheduledCount);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Error en replaceScheduledAlarms", e);
            call.reject("Error programando lote de alarmas: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setSessionActive(PluginCall call) {
        boolean active = call.getBoolean("active", false);
        String username = call.getString("username", "");
        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit().putBoolean(KEY_SESSION_ACTIVE, active);
        if (active && username != null && !username.isEmpty()) {
            editor.putString(KEY_SESSION_USER, username.trim().toLowerCase());
        } else if (!active) {
            editor.remove(KEY_SESSION_USER);
            editor.remove(KEY_SAVED_ALARMS_JSON);
        }
        editor.commit();

        if (!active) {
            performCancelAllAlarms(context, true);
        } else {
            UpnAlarmReceiver.ensureNotificationChannel(context);
        }

        JSObject ret = new JSObject();
        ret.put("success", true);
        ret.put("active", active);
        call.resolve(ret);
    }

    @PluginMethod
    public void scheduleExactAlarm(PluginCall call) {
        int notifId = call.getInt("id", 1000);
        String title = call.getString("title", "🔔 UPN Control Docente");
        String body = call.getString("body", "Alerta de ronda docente");
        String username = call.getString("username", "");
        Long triggerAtMillis = call.getLong("timestamp");

        if (triggerAtMillis == null || triggerAtMillis <= System.currentTimeMillis()) {
            call.reject("Timestamp inválido o en el pasado");
            return;
        }

        boolean ok = doScheduleExactAlarm(notifId, title, body, username, triggerAtMillis);
        if (ok) {
            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("id", notifId);
            call.resolve(ret);
        } else {
            call.reject("No se pudo programar la alarma nativa");
        }
    }

    @PluginMethod
    public void cancelExactAlarm(PluginCall call) {
        Context context = getContext();
        int notifId = call.getInt("id", 1000);
        try {
            cancelAlarmById(context, notifId);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    private void cancelAlarmById(Context context, int notifId) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        int flags = PendingIntent.FLAG_NO_CREATE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }

        // Cancelar tanto intents nuevos (con action específica) como intents heredados sin action
        Intent intentWithAction = new Intent(context, UpnAlarmReceiver.class);
        intentWithAction.setAction("edu.pe.upn.controldoc.ALARM_" + notifId);
        PendingIntent pi1 = PendingIntent.getBroadcast(context, notifId, intentWithAction, flags);
        if (pi1 != null) {
            alarmManager.cancel(pi1);
            pi1.cancel();
        }

        Intent legacyIntent = new Intent(context, UpnAlarmReceiver.class);
        PendingIntent pi2 = PendingIntent.getBroadcast(context, notifId, legacyIntent, flags);
        if (pi2 != null) {
            alarmManager.cancel(pi2);
            pi2.cancel();
        }
    }

    private void performCancelAllAlarms(Context context, boolean clearDelivered) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            Set<String> trackedIds = new HashSet<>(prefs.getStringSet(KEY_ALARM_IDS, new HashSet<>()));
            for (String idStr : trackedIds) {
                try {
                    cancelAlarmById(context, Integer.parseInt(idStr));
                } catch (Exception ignored) {}
            }
            SharedPreferences.Editor editor = prefs.edit().remove(KEY_ALARM_IDS);
            if (clearDelivered) {
                editor.remove(KEY_SAVED_ALARMS_JSON);
            }
            editor.commit();

            // Cancelar también IDs heredados de versiones anteriores
            for (int id = 1000; id <= 1040; id++) cancelAlarmById(context, id);
            for (int id = 2000; id <= 2040; id++) cancelAlarmById(context, id);
            for (int id = 5000; id <= 5040; id++) cancelAlarmById(context, id);
            for (int id = 10101; id <= 10115; id++) cancelAlarmById(context, id);
            for (int id = 20000; id <= 20040; id++) cancelAlarmById(context, id);
            for (int id = 25000; id <= 25040; id++) cancelAlarmById(context, id);
            for (int id = 30000; id <= 30040; id++) cancelAlarmById(context, id);
            for (int id = 35000; id <= 35040; id++) cancelAlarmById(context, id);
            cancelAlarmById(context, 9999);

            if (clearDelivered) {
                // Limpiar cualquier notificación activa en la barra de estado solo al cerrar sesión
                NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.cancelAll();
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Error en performCancelAllAlarms", e);
        }
    }

    @PluginMethod
    public void cancelAllAlarms(PluginCall call) {
        Context context = getContext();
        try {
            performCancelAllAlarms(context, true);
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void testAlarmInSeconds(PluginCall call) {
        int seconds = call.getInt("seconds", 10);
        String username = call.getString("username", "");
        long target = System.currentTimeMillis() + (seconds * 1000L);
        int notifId = 9999;
        String title = "🔔 Alarma UPN (App Cerrada / Segundo Plano)";
        String body = "¡Excelente! Las alarmas y notificaciones funcionan con la app cerrada o minimizada.";

        // Si se pasa usuario explícito, asegurar que la bandera de sesión esté activa
        Context context = getContext();
        if (username != null && !username.isEmpty()) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                .putBoolean(KEY_SESSION_ACTIVE, true)
                .putString(KEY_SESSION_USER, username.trim().toLowerCase())
                .commit();
        }

        boolean ok = doScheduleExactAlarm(notifId, title, body, username, target);
        JSObject ret = new JSObject();
        ret.put("success", ok);
        ret.put("seconds", seconds);
        call.resolve(ret);
    }
}
