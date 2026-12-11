package app.seraphon.player;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "FolderImport")
public class FolderImportPlugin extends Plugin {
    private final ExecutorService tasks = Executors.newSingleThreadExecutor();
    private final Map<String, Uri> selected = new ConcurrentHashMap<>();
    private final Map<String, File> staged = new ConcurrentHashMap<>();

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "onFolderPicked");
    }

    @ActivityCallback
    private void onFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent response = result.getData();
        Uri folder = response == null ? null : response.getData();
        if (result.getResultCode() != Activity.RESULT_OK || folder == null) {
            call.resolve(new JSObject().put("files", new JSArray()));
            return;
        }
        tasks.execute(() -> {
            try {
                call.resolve(new JSObject().put("files", readFolder(folder)));
            } catch (Exception error) {
                call.reject("This folder could not be read.", error);
            }
        });
    }

    private JSArray readFolder(Uri tree) {
        selected.clear();
        JSArray entries = new JSArray();
        Set<String> visited = new HashSet<>();
        ArrayDeque<String> pending = new ArrayDeque<>();
        pending.add(DocumentsContract.getTreeDocumentId(tree));
        String[] columns = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE};
        while (!pending.isEmpty()) {
            String directory = pending.removeFirst();
            if (!visited.add(directory)) continue;
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, directory);
            try (Cursor cursor = getContext().getContentResolver().query(children, columns, null, null, null)) {
                if (cursor == null) continue;
                while (cursor.moveToNext()) {
                    String id = cursor.getString(0);
                    String name = cursor.getString(1);
                    String mime = cursor.getString(2);
                    if (Document.MIME_TYPE_DIR.equals(mime)) {
                        pending.add(id);
                    } else if (name != null && (name.toLowerCase(Locale.ROOT).matches(".*\\.(mp3|flac|wav|ogg|opus|m4a|aac)$") ||
                            (mime != null && mime.startsWith("audio/")))) {
                        String token = UUID.randomUUID().toString();
                        selected.put(token, DocumentsContract.buildDocumentUriUsingTree(tree, id));
                        entries.put(new JSObject().put("id", token).put("name", name).put("mime", mime));
                    }
                }
            }
        }
        return entries;
    }

    @PluginMethod
    public void stage(PluginCall call) {
        String token = call.getString("id");
        Uri uri = token == null ? null : selected.remove(token);
        if (uri == null) {
            call.reject("Select the folder again to read this file.");
            return;
        }
        tasks.execute(() -> {
            File temporary = null;
            try {
                temporary = File.createTempFile("seraphon-track-", ".audio", getContext().getCacheDir());
                try (InputStream source = getContext().getContentResolver().openInputStream(uri);
                     FileOutputStream target = new FileOutputStream(temporary)) {
                    if (source == null) throw new IOException("Unable to open the selected audio file.");
                    byte[] bytes = new byte[64 * 1024];
                    int count;
                    while ((count = source.read(bytes)) != -1) target.write(bytes, 0, count);
                }
                staged.put(token, temporary);
                call.resolve(new JSObject().put("path", temporary.getAbsolutePath()));
            } catch (Exception error) {
                if (temporary != null) temporary.delete();
                call.reject("The selected audio could not be copied.", error);
            }
        });
    }

    @PluginMethod
    public void release(PluginCall call) {
        String token = call.getString("id");
        File temporary = token == null ? null : staged.remove(token);
        if (temporary != null) temporary.delete();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        tasks.shutdownNow();
        for (File file : staged.values()) file.delete();
        staged.clear();
        selected.clear();
    }
}
