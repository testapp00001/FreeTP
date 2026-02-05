import * as vscode from 'vscode';
import { FtpQueue } from '../ftp/FtpQueue';
import { TransferHistoryItem } from '../types';
import { formatFileSize, formatDuration } from '../utils/fileUtils';
import * as path from 'path';

/**
 * Tree item for Transfer History
 */
class HistoryTreeItem extends vscode.TreeItem {
    constructor(public readonly historyItem: TransferHistoryItem) {
        const fileName = path.basename(historyItem.localPath);
        super(fileName, vscode.TreeItemCollapsibleState.None);

        const icon = historyItem.type === 'upload' ? '↑' : '↓';
        const statusIcon = historyItem.success ? '✓' : '✗';
        const time = new Date(historyItem.timestamp).toLocaleTimeString();
        
        this.description = `${statusIcon} ${time} (${formatDuration(historyItem.duration)})`;
        this.tooltip = this.createTooltip();
        this.contextValue = historyItem.success ? 'historySuccess' : 'historyFailed';
        
        this.iconPath = historyItem.success 
            ? new vscode.ThemeIcon('pass', new vscode.ThemeColor('testing.iconPassed'))
            : new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
    }

    private createTooltip(): string {
        const item = this.historyItem;
        let tooltip = `${item.type.toUpperCase()} ${item.success ? 'Success' : 'Failed'}\n`;
        tooltip += `Local: ${item.localPath}\n`;
        tooltip += `Remote: ${item.remotePath}\n`;
        tooltip += `Size: ${formatFileSize(item.size)}\n`;
        tooltip += `Duration: ${formatDuration(item.duration)}\n`;
        tooltip += `Time: ${new Date(item.timestamp).toLocaleString()}\n`;
        if (item.error) {
            tooltip += `Error: ${item.error}\n`;
        }
        return tooltip;
    }
}

/**
 * Tree data provider for Transfer History view
 */
export class FtpHistoryProvider implements vscode.TreeDataProvider<HistoryTreeItem> {
    private _onDidChangeTreeData = new vscode.EventEmitter<HistoryTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

    private queue: FtpQueue;

    constructor(queue: FtpQueue) {
        this.queue = queue;

        // Subscribe to history changes
        this.queue.onHistoryChange(() => this.refresh());
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: HistoryTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(): Promise<HistoryTreeItem[]> {
        const items = this.queue.getHistory();
        return items.map(item => new HistoryTreeItem(item));
    }

    dispose(): void {
        this._onDidChangeTreeData.dispose();
    }
}
