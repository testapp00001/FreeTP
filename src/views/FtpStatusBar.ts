import * as vscode from 'vscode';
import { FtpConnectionManager } from '../ftp/FtpConnectionManager';
import { ConnectionStatus } from '../types';

/**
 * Status bar item for FTP connection status
 */
export class FtpStatusBar {
    private statusBarItem: vscode.StatusBarItem;
    private connectionManager: FtpConnectionManager;

    constructor(connectionManager: FtpConnectionManager) {
        this.connectionManager = connectionManager;

        // Create status bar item
        this.statusBarItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Left,
            100
        );
        
        this.statusBarItem.command = 'freetp.switchProfile';
        this.updateStatus(this.connectionManager.status);

        // Subscribe to status changes
        this.connectionManager.onStatusChange((status) => {
            this.updateStatus(status);
        });

        this.statusBarItem.show();
    }

    private updateStatus(status: ConnectionStatus): void {
        const profile = this.connectionManager.getProfile();
        
        switch (status) {
            case 'connected':
                this.statusBarItem.text = `$(plug) FTP: ${profile?.host || 'Connected'}`;
                this.statusBarItem.backgroundColor = undefined;
                this.statusBarItem.tooltip = `Connected to ${profile?.host}\nClick to switch profile`;
                break;
            case 'connecting':
                this.statusBarItem.text = `$(sync~spin) FTP: Connecting...`;
                this.statusBarItem.backgroundColor = undefined;
                this.statusBarItem.tooltip = 'Connecting to FTP server...';
                break;
            case 'disconnected':
                this.statusBarItem.text = `$(plug) FTP: Disconnected`;
                this.statusBarItem.backgroundColor = undefined;
                this.statusBarItem.tooltip = 'Click to connect';
                break;
            case 'error':
                this.statusBarItem.text = `$(error) FTP: Error`;
                this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
                this.statusBarItem.tooltip = 'Connection error. Click to reconnect';
                break;
        }
    }

    /**
     * Show transfer progress on status bar
     */
    showProgress(message: string): void {
        const currentText = this.statusBarItem.text;
        this.statusBarItem.text = `$(sync~spin) ${message}`;
        
        // Restore after 2 seconds
        setTimeout(() => {
            if (this.statusBarItem.text.includes(message)) {
                this.updateStatus(this.connectionManager.status);
            }
        }, 2000);
    }

    dispose(): void {
        this.statusBarItem.dispose();
    }
}
