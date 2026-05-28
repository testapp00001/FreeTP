# FreeTP

A powerful FTP/FTPS extension for VS Code - Connect, sync, compare, and transfer files with ease. FreeTP handles your files securely, keeps your server connection clean, and supports sophisticated subfolder-to-profile mappings for complex multi-server projects.

---

## Key Features

### 🔌 Intelligent Connection Lifecycle (New!)
- **Inactivity Auto-Disconnect**: Automatically closes active FTP sockets after a configurable period of inactivity (default: 3 minutes) to avoid hanging connections and respect server IP limits.
- **Transparent Reconnection**: The extension seamlessly reconnects in the background the moment you trigger an action (such as saving a file or running a sync), with zero manual effort and no connection errors.
- **Secure credentials**: Passwords are encrypted and safely stored in VS Code's native OS-level `SecretStorage`.
- **FTPS support**: Robust FTP over TLS/SSL encryption.

### 📁 Advanced Subfolder-to-Profile Mappings (New!)
- **Multi-Profile Folder Routing**: Map specific local folders (e.g., `src/frontend` and `src/backend`) to completely different FTP profiles or unique remote target paths.
- **Relative Path Alignment**: Files inside a mapped subfolder are resolved relative to that subfolder, guaranteeing perfectly aligned deployments without redundant nested directories.
- **Background Profile Switching**: The transfer queue automatically switches or reconnects to the correct FTP target profile on the fly based on which files are being uploaded/downloaded.

### 🔄 Symmetrical Sync & Compare
- **Side-by-Side Diff View**: Instantly compare any local file against its remote counterpart in VS Code's native diff editor.
- **Interactive Sync Preview**: See exactly which files will be uploaded, downloaded, or deleted before initiating bulk transfers.
- **Bi-Directional Sync**: Support for Sync Local → Remote and Sync Remote → Local.

### ⚡ Fast Bulk Transfers & Queue
- **High-Performance Queue**: Displays transfer status, real-time speeds, and progress tracking.
- **Queue Controls**: Pause, resume, or clear your transfers at any time.
- **Automated Retries**: Automatically retries failed files up to 3 times before registering a failure.

---

## Quick Start

1. **Open your project** in VS Code.
2. **Click the FreeTP icon** in the Activity Bar (left sidebar).
3. **Click "Connect"** to create a new connection profile.
4. **Enter your FTP details** (host, port, username, password).
5. **Start transferring files!**

---

## Configuration

### Extension Settings

Open Settings (`Ctrl+,` or `Cmd+,`) and search for "freetp":

| Setting | Default | Description |
| :--- | :--- | :--- |
| `freetp.autoUploadOnSave` | `false` | Automatically upload files to the server when saved |
| `freetp.autoDisconnectInterval` | `3` | Minutes of inactivity before automatically closing connection (0 to disable) |
| `freetp.autoReconnect` | `true` | Auto-reconnect on connection loss |
| `freetp.confirmBeforeUpload` | `true` | Show confirmation before uploading files |
| `freetp.confirmBeforeDownload` | `true` | Show confirmation before downloading files (overwrite local) |
| `freetp.confirmBeforeDelete` | `true` | Show confirmation before deleting remote files |
| `freetp.parallelConnections` | `3` | Number of parallel FTP connections for queue tasks |
| `freetp.connectionTimeout` | `30000` | Connection timeout in milliseconds |
| `freetp.showTransferNotifications` | `true` | Show status notifications on transfer completions |

### Workspace Configuration (`.ftpconfig.json`)

Your FTP profiles and mappings are stored in `.vscode/ftpconfig.json` (or `.ftpconfig.json` in your workspace root):

```json
{
  "version": "1.0.0",
  "profiles": [
    {
      "name": "Production Frontend",
      "host": "ftp.example.com",
      "port": 21,
      "username": "deploy_user",
      "remotePath": "/var/www/my-app/public",
      "protocol": "ftps",
      "passive": true,
      "autoConnect": false
    },
    {
      "name": "Production Backend",
      "host": "ftp.example.com",
      "port": 21,
      "username": "deploy_user",
      "remotePath": "/var/www/my-app/api",
      "protocol": "ftps",
      "passive": true,
      "autoConnect": false
    }
  ],
  "activeProfile": "Production Frontend",
  "folderMappings": {
    "src/frontend": "Production Frontend",
    "src/backend": "Production Backend"
  }
}
```

> 🔒 **Security Notice**: Passwords are never written to this configuration file. They are stored securely in VS Code's OS-level credentials vault.

### Exclude Files (`.ftpignore`)

To ignore specific directories or file extensions, create a `.ftpignore` file in your workspace root (supporting standard `.gitignore` syntax):

```gitignore
# Dependencies
node_modules/
vendor/

# Version control
.git/

# IDE config files
.vscode/

# Build artifacts & temp files
dist/
build/
*.log
.env
```

---

## Keyboard Shortcuts

| Shortcut | Command |
| :--- | :--- |
| `Ctrl+Shift+U` / `Cmd+Shift+U` | Upload current active file |
| `Ctrl+Shift+D` / `Cmd+Shift+D` | Download current active file |
| `Ctrl+Shift+C` / `Cmd+Shift+C` | Compare active file with remote counterpart |

---

## Commands

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and search for **FreeTP**:

- `FreeTP: Connect to FTP Server`
- `FreeTP: Disconnect`
- `FreeTP: Upload File`
- `FreeTP: Upload Folder`
- `FreeTP: Download File`
- `FreeTP: Download Folder`
- `FreeTP: Compare with Remote`
- `FreeTP: Preview Sync Changes`
- `FreeTP: Sync Local → Remote`
- `FreeTP: Sync Remote → Local`
- `FreeTP: Map Folder to Profile`
- `FreeTP: Remove Folder Mapping`
- `FreeTP: Switch Connection Profile`
- `FreeTP: Edit Connection Profile`
- `FreeTP: Pause/Resume/Clear Transfer Queue`

---

## Contributing

We welcome contributions to FreeTP! Please check out [CONTRIBUTING.md](CONTRIBUTING.md) for local development setup, branching rules, and PR standards.

## License

MIT
