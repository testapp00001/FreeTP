import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { FtpQueue } from '../ftp/FtpQueue';
import { IgnoreManager } from '../config/IgnoreManager';
import { logger } from '../utils/logger';
import { getWorkspaceRoot, localToRemotePath, getAllFiles, getFileStats } from '../utils/fileUtils';

/**
 * Register upload commands
 */
export function registerUploadCommands(
    context: vscode.ExtensionContext,
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    refreshExplorer: () => void
): void {
    // Upload single file
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.uploadFile', async (uri?: vscode.Uri) => {
            await uploadFile(connectionManager, queue, ignoreManager, uri, refreshExplorer);
        })
    );

    // Upload folder
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.uploadFolder', async (uri?: vscode.Uri) => {
            await uploadFolder(connectionManager, queue, ignoreManager, uri, refreshExplorer);
        })
    );

    // Auto upload on save
    context.subscriptions.push(
        vscode.workspace.onDidSaveTextDocument(async (document) => {
            const config = vscode.workspace.getConfiguration('freetp');
            if (config.get<boolean>('autoUploadOnSave', false) && connectionManager.isConnected) {
                await uploadFile(connectionManager, queue, ignoreManager, document.uri, refreshExplorer, true);
            }
        })
    );
}

async function uploadFile(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    uri?: vscode.Uri,
    refreshExplorer?: () => void,
    isAutoUpload = false
): Promise<void> {
    try {
        // Get file path
        let filePath: string;
        
        if (uri) {
            filePath = uri.fsPath;
        } else {
            // Use active editor
            const activeEditor = vscode.window.activeTextEditor;
            if (!activeEditor) {
                vscode.window.showWarningMessage('No file selected');
                return;
            }
            filePath = activeEditor.document.uri.fsPath;
        }

        // Check if connected
        if (!connectionManager.isConnected) {
            vscode.window.showWarningMessage('Not connected to FTP server');
            return;
        }

        // Check ignore patterns
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            vscode.window.showErrorMessage('No workspace folder open');
            return;
        }

        const relativePath = path.relative(workspaceRoot, filePath);
        if (ignoreManager.isIgnored(relativePath)) {
            if (!isAutoUpload) {
                vscode.window.showWarningMessage(`File is ignored: ${relativePath}`);
            }
            return;
        }

        // Get remote path
        const profile = connectionManager.getProfile();
        if (!profile) {
            return;
        }

        const remotePath = localToRemotePath(filePath, workspaceRoot, profile.remotePath);

        // Confirmation
        const config = vscode.workspace.getConfiguration('freetp');
        if (!isAutoUpload && config.get<boolean>('confirmBeforeUpload', true)) {
            const confirm = await vscode.window.showInformationMessage(
                `Upload ${path.basename(filePath)} to ${remotePath}?`,
                'Upload',
                'Cancel'
            );
            if (confirm !== 'Upload') {
                return;
            }
        }

        // Get file size
        const stats = await getFileStats(filePath);
        const size = stats?.size || 0;

        // Add to queue
        queue.addUpload(filePath, remotePath, size);
        
        if (!isAutoUpload) {
            vscode.window.showInformationMessage(`Uploading: ${path.basename(filePath)}`);
        }

        logger.info(`Queued upload: ${filePath} -> ${remotePath}`);

        // Refresh after upload completes
        if (refreshExplorer) {
            setTimeout(refreshExplorer, 1000);
        }
    } catch (error) {
        logger.error('Upload failed', error as Error);
        vscode.window.showErrorMessage(`Upload failed: ${(error as Error).message}`);
    }
}

async function uploadFolder(
    connectionManager: FtpConnectionManager,
    queue: FtpQueue,
    ignoreManager: IgnoreManager,
    uri?: vscode.Uri,
    refreshExplorer?: () => void
): Promise<void> {
    try {
        // Get folder path
        let folderPath: string;
        
        if (uri) {
            folderPath = uri.fsPath;
        } else {
            // Show folder picker
            const folders = await vscode.window.showOpenDialog({
                canSelectFiles: false,
                canSelectFolders: true,
                canSelectMany: false,
                title: 'Select folder to upload'
            });
            
            if (!folders || folders.length === 0) {
                return;
            }
            folderPath = folders[0].fsPath;
        }

        // Check if connected
        if (!connectionManager.isConnected) {
            vscode.window.showWarningMessage('Not connected to FTP server');
            return;
        }

        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            vscode.window.showErrorMessage('No workspace folder open');
            return;
        }

        const profile = connectionManager.getProfile();
        if (!profile) {
            return;
        }

        // Get all files in folder
        const allFiles = await getAllFiles(folderPath);
        
        // Filter ignored files
        const filesToUpload = allFiles.filter(file => {
            const relativePath = path.relative(workspaceRoot, file);
            return !ignoreManager.isIgnored(relativePath);
        });

        if (filesToUpload.length === 0) {
            vscode.window.showWarningMessage('No files to upload (all files ignored)');
            return;
        }

        // Confirmation
        const config = vscode.workspace.getConfiguration('freetp');
        if (config.get<boolean>('confirmBeforeUpload', true)) {
            const confirm = await vscode.window.showInformationMessage(
                `Upload ${filesToUpload.length} files from ${path.basename(folderPath)}?`,
                'Upload All',
                'Cancel'
            );
            if (confirm !== 'Upload All') {
                return;
            }
        }

        // Prepare upload items
        const uploadItems: { localPath: string; remotePath: string; size?: number }[] = [];
        
        for (const file of filesToUpload) {
            const remotePath = localToRemotePath(file, workspaceRoot, profile.remotePath);
            const stats = await getFileStats(file);
            uploadItems.push({
                localPath: file,
                remotePath,
                size: stats?.size || 0
            });
        }

        // Add all to queue
        queue.addUploads(uploadItems);
        
        vscode.window.showInformationMessage(`Uploading ${uploadItems.length} files...`);
        logger.info(`Queued ${uploadItems.length} files for upload`);

        // Refresh after uploads complete
        if (refreshExplorer) {
            setTimeout(refreshExplorer, 2000);
        }
    } catch (error) {
        logger.error('Folder upload failed', error as Error);
        vscode.window.showErrorMessage(`Upload failed: ${(error as Error).message}`);
    }
}
