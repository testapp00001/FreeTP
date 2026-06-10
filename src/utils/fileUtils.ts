import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

/**
 * Get the workspace root folder
 */
export function getWorkspaceRoot(): string | undefined {
    if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
        return vscode.workspace.workspaceFolders[0].uri.fsPath;
    }
    return undefined;
}

/**
 * Convert local path to remote path
 */
export function localToRemotePath(localPath: string, workspaceRoot: string, remotePath: string): string {
    const relativePath = path.relative(workspaceRoot, localPath);
    return path.posix.join(remotePath, relativePath.replace(/\\/g, '/'));
}

/**
 * Convert remote path to local path
 */
export function remoteToLocalPath(remoteFilePath: string, workspaceRoot: string, remotePath: string): string {
    // Remove the remote base path to get relative path
    let relativePath = remoteFilePath;
    if (remoteFilePath.startsWith(remotePath)) {
        relativePath = remoteFilePath.substring(remotePath.length);
    }
    // Remove leading slash if present
    if (relativePath.startsWith('/')) {
        relativePath = relativePath.substring(1);
    }
    return path.join(workspaceRoot, relativePath);
}

/**
 * Ensure directory exists
 */
export async function ensureDir(dirPath: string): Promise<void> {
    await fs.promises.mkdir(dirPath, { recursive: true });
}

/**
 * Check if path is a file
 */
export async function isFile(filePath: string): Promise<boolean> {
    try {
        const stat = await fs.promises.stat(filePath);
        return stat.isFile();
    } catch {
        return false;
    }
}

/**
 * Check if path is a directory
 */
export async function isDirectory(dirPath: string): Promise<boolean> {
    try {
        const stat = await fs.promises.stat(dirPath);
        return stat.isDirectory();
    } catch {
        return false;
    }
}

/**
 * Get file stats
 */
export async function getFileStats(filePath: string): Promise<fs.Stats | null> {
    try {
        return await fs.promises.stat(filePath);
    } catch {
        return null;
    }
}

/**
 * Get all files in a directory recursively
 */
export async function getAllFiles(dirPath: string): Promise<string[]> {
    const files: string[] = [];
    
    async function scan(currentPath: string): Promise<void> {
        const entries = await fs.promises.readdir(currentPath, { withFileTypes: true });
        
        for (const entry of entries) {
            const fullPath = path.join(currentPath, entry.name);
            if (entry.isDirectory()) {
                await scan(fullPath);
            } else if (entry.isFile()) {
                files.push(fullPath);
            }
        }
    }
    
    await scan(dirPath);
    return files;
}

/**
 * Format file size for display
 */
export function formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const k = 1024;
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${units[i]}`;
}

/**
 * Format duration for display
 */
export function formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    if (ms < 3600000) return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
    return `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m`;
}

/**
 * Generate unique ID
 */
export function generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Create temp file path for remote file comparison
 */
export function getTempFilePath(remotePath: string): string {
    const tempDir = path.join(require('os').tmpdir(), 'freetp');
    const fileName = path.basename(remotePath);
    const uniqueName = `${Date.now()}-${fileName}`;
    return path.join(tempDir, uniqueName);
}

/**
 * Show a notification message that automatically closes after a specified duration
 */
export function showAutoDismissNotification(message: string, durationMs: number = 3000): void {
    vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: message,
        cancellable: false
    }, async () => {
        await new Promise(resolve => setTimeout(resolve, durationMs));
    });
}

