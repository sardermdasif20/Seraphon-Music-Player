package app.seraphon.player;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FolderImportPlugin.class);
        registerPlugin(ThemeExportPlugin.class);
        registerPlugin(AndroidMediaPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
