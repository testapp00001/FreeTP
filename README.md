# FreeTP

A powerful FTP extension for VS Code - Connect, sync, compare, and transfer files with ease.

![FreeTP Banner](media/ftp-icon.svg)

## Features

### 🔌 Easy Connection Management

- **Multiple profiles**: Save and switch between different FTP servers
- **Secure credentials**: Passwords stored using VS Code's SecretStorage
- **FTPS support**: Secure FTP over TLS/SSL
- **Auto-reconnect**: Automatically reconnect when connection drops

### 📁 File Explorer

- **Tree view**: Browse remote files in a familiar tree structure
- **Context menus**: Right-click for quick actions
- **Icons**: File type icons for easy identification
- **Refresh**: Instantly refresh to see latest changes

### ⬆️ Upload Files

- **Single file**: Upload the current file with a keyboard shortcut
- **Folder upload**: Upload entire directories recursively
- **Auto-upload on save**: Automatically upload when you save a file
- **Drag & drop**: (Coming soon)

### ⬇️ Download Files

- **Single file**: Download any remote file
- **Folder download**: Download entire directories
- **Open remote file**: View remote files without downloading permanently

### 🔄 Sync & Compare

- **Preview sync**: See what will change before syncing
- **Local → Remote**: Push your local changes to server
- **Remote → Local**: Pull server changes to local
- **Diff view**: Compare local vs remote files side-by-side

### ⚡ Fast Bulk Transfers

- **Parallel connections**: 3-5 concurrent FTP connections
- **Transfer queue**: View and manage pending transfers
- **Progress tracking**: Real-time progress for all transfers
- **Pause/Resume**: Control the transfer queue
- **Auto-retry**: Automatic retry on failed transfers

### 📋 Additional Features

- **Transfer history**: View past transfers with success/failure status
- **Ignore patterns**: `.ftpignore` file support (gitignore syntax)
- **Keyboard shortcuts**: Quick access to common actions
- **Status bar**: Connection status at a glance

## Installation

1. Open VS Code
2. Go to Extensions (Ctrl+Shift+X)
3. Search for "FreeTP"
4. Click Install

Or install from VSIX:

```bash
code --install-extension freetp-1.0.0.vsix
```

## Quick Start

1. **Open your project** in VS Code
2. **Click the FreeTP icon** in the Activity Bar (left sidebar)
3. **Click "Connect"** and create a new profile
4. **Enter your FTP details**: host, port, username, password
5. **Start transferring files!**

## Configuration

### Settings

Open Settings (Ctrl+,) and search for "freetp":

| Setting                            | Default | Description                             |
| ---------------------------------- | ------- | --------------------------------------- |
| `freetp.autoUploadOnSave`          | `false` | Automatically upload files when saved   |
| `freetp.confirmBeforeUpload`       | `true`  | Show confirmation before uploading      |
| `freetp.confirmBeforeDownload`     | `true`  | Show confirmation before downloading    |
| `freetp.confirmBeforeDelete`       | `true`  | Show confirmation before deleting       |
| `freetp.parallelConnections`       | `3`     | Number of parallel FTP connections      |
| `freetp.connectionTimeout`         | `30000` | Connection timeout in milliseconds      |
| `freetp.autoReconnect`             | `true`  | Auto-reconnect on connection loss       |
| `freetp.showTransferNotifications` | `true`  | Show notifications on transfer complete |

### Profile Configuration

FTP profiles are stored in `.ftpconfig.json` in your workspace root:

```json
{
  "version": "1.0.0",
  "profiles": [
    {
      "name": "Production Server",
      "host": "ftp.example.com",
      "port": 21,
      "username": "user",
      "remotePath": "/var/www/html",
      "protocol": "ftps",
      "passive": true,
      "autoConnect": false
    }
  ],
  "activeProfile": "Production Server"
}
```

> **Note**: Passwords are NOT stored in this file. They are securely stored in VS Code's SecretStorage.

### Ignore Patterns

Create a `.ftpignore` file in your workspace root:

```gitignore
# Dependencies
node_modules/
vendor/

# Version control
.git/

# IDE files
.vscode/
.idea/

# Build artifacts
dist/
build/

# Environment files
.env
.env.local
```

## Keyboard Shortcuts

| Shortcut       | Command             |
| -------------- | ------------------- |
| `Ctrl+Shift+U` | Upload current file |
| `Ctrl+Shift+D` | Download file       |
| `Ctrl+Shift+C` | Compare with remote |

## Commands

Open Command Palette (Ctrl+Shift+P) and type "FreeTP":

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
- `FreeTP: Pause Transfer Queue`
- `FreeTP: Resume Transfer Queue`
- `FreeTP: Clear Transfer Queue`
- `FreeTP: Switch Connection Profile`
- `FreeTP: Edit Connection Profile`

## Security

- **Passwords are encrypted**: Using VS Code's SecretStorage API
- **FTPS supported**: For encrypted data transfer
- **Workspace Trust**: Respects VS Code's workspace trust settings

## Known Issues

- Large file transfers may timeout on slow connections
- Some FTP servers with non-standard configurations may not work

## Contributing

Found a bug or have a suggestion? Please open an issue on GitHub!

## License

MIT

---

**Enjoy using FreeTP!** 🚀
