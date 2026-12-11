package app.seraphon.player;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "ThemeExport")
public class ThemeExportPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String json = call.getString("json");
        if (name == null || !name.matches("[a-z0-9-]{1,64}\\.seraphon\\.json") ||
                json == null || json.getBytes(StandardCharsets.UTF_8).length > 24000) {
            call.reject("The theme could not be exported.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "onDestinationPicked");
    }

    @ActivityCallback
    private void onDestinationPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri destination = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || destination == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        byte[] bytes = call.getString("json", "").getBytes(StandardCharsets.UTF_8);
        getBridge().execute(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(destination, "wt")) {
                if (stream == null) throw new IOException("The selected folder could not be opened.");
                stream.write(bytes);
                call.resolve(new JSObject().put("saved", true));
            } catch (Exception error) {
                call.reject("The theme could not be saved to the selected folder.", error);
            }
        });
    }
}
