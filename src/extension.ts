import * as vscode from 'vscode';
import { FtpConnectionManager } from './ftp/FtpConnectionManager';
import { FtpQueue } from './ftp/FtpQueue';
import { ProfileManager } from './config/ProfileManager';
import { IgnoreManager } from './config/IgnoreManager';
import { FtpExplorerProvider } from './views/FtpExplorerProvider';
import { FtpQueueProvider } from './views/FtpQueueProvider';
import { FtpHistoryProvider } from './views/FtpHistoryProvider';
import { FtpStatusBar } from './views/FtpStatusBar';
import { registerConnectCommands } from './commands/connect';
import { registerUploadCommands } from './commands/upload';
import { registerDownloadCommands } from './commands/download';
import { registerSyncCommands } from './commands/sync';
import { registerCompareCommands } from './commands/compare';
import { registerFileCommands } from './commands/fileOperations';
import { registerQueueCommands } from './commands/queue';
import { logger } from './utils/logger';

let connectionManager: FtpConnectionManager;
let queue: FtpQueue;
let profileManager: ProfileManager;
let ignoreManager: IgnoreManager;
let ftpExplorerProvider: FtpExplorerProvider;
let ftpQueueProvider: FtpQueueProvider;
let ftpHistoryProvider: FtpHistoryProvider;
let statusBar: FtpStatusBar;

export async function activate(context: vscode.ExtensionContext) {
    logger.info('FreeTP extension activating...');

    try {
        // Initialize managers
        connectionManager = FtpConnectionManager.getInstance(context);
        profileManager = ProfileManager.getInstance(context);
        ignoreManager = IgnoreManager.getInstance();
        queue = FtpQueue.getInstance(connectionManager);

        // Initialize ignore patterns
        await ignoreManager.initialize();

        // Load workspace config
        await profileManager.loadWorkspaceConfig();

        // Create tree view providers
        ftpExplorerProvider = new FtpExplorerProvider(connectionManager);
        ftpQueueProvider = new FtpQueueProvider(queue);
        ftpHistoryProvider = new FtpHistoryProvider(queue);

        // Register tree views
        const explorerView = vscode.window.createTreeView('ftpExplorer', {
            treeDataProvider: ftpExplorerProvider,
            showCollapseAll: true
        });

        const queueView = vscode.window.createTreeView('ftpQueue', {
            treeDataProvider: ftpQueueProvider
        });

        const historyView = vscode.window.createTreeView('ftpHistory', {
            treeDataProvider: ftpHistoryProvider
        });

        context.subscriptions.push(explorerView, queueView, historyView);

        // Create status bar
        statusBar = new FtpStatusBar(connectionManager);
        context.subscriptions.push(statusBar);

        // Refresh function
        const refreshExplorer = () => ftpExplorerProvider.refresh();

        // Register all commands
        registerConnectCommands(context, connectionManager, profileManager, refreshExplorer);
        registerUploadCommands(context, connectionManager, queue, ignoreManager, profileManager, refreshExplorer);
        registerDownloadCommands(context, connectionManager, queue, profileManager);
        registerSyncCommands(context, connectionManager, queue, ignoreManager, profileManager, refreshExplorer);
        registerCompareCommands(context, connectionManager, profileManager);
        registerFileCommands(context, connectionManager, refreshExplorer);
        registerQueueCommands(context, queue);

        // Set initial context
        await vscode.commands.executeCommand('setContext', 'freetp.connected', false);
        await vscode.commands.executeCommand('setContext', 'freetp.queueRunning', false);

        // Auto-connect if configured
        const activeProfile = profileManager.getActiveProfileName();
        if (activeProfile) {
            const profile = profileManager.getProfile(activeProfile);
            if (profile?.autoConnect) {
                logger.info(`Auto-connecting to ${profile.name}...`);
                connectionManager.connect(profile);
            }
        }

        logger.info('FreeTP extension activated successfully!');
        
    } catch (error) {
        logger.error('Failed to activate extension', error as Error);
        vscode.window.showErrorMessage(`FreeTP: Failed to activate - ${(error as Error).message}`);
    }
}

export function deactivate() {
    logger.info('FreeTP extension deactivating...');

    // Clean up
    if (connectionManager) {
        connectionManager.disconnect();
        connectionManager.dispose();
    }
    if (queue) {
        queue.dispose();
    }
    if (profileManager) {
        profileManager.dispose();
    }
    if (ignoreManager) {
        ignoreManager.dispose();
    }
    if (ftpExplorerProvider) {
        ftpExplorerProvider.dispose();
    }
    if (ftpQueueProvider) {
        ftpQueueProvider.dispose();
    }
    if (ftpHistoryProvider) {
        ftpHistoryProvider.dispose();
    }
    if (statusBar) {
        statusBar.dispose();
    }

    logger.info('FreeTP extension deactivated');
}
