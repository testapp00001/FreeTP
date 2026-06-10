import * as vscode from 'vscode';
import { FtpQueue } from '../ftp/FtpQueue';
import { showAutoDismissNotification } from '../utils/fileUtils';

/**
 * Register queue control commands
 */
export function registerQueueCommands(
    context: vscode.ExtensionContext,
    queue: FtpQueue
): void {
    // Pause queue
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.pauseQueue', () => {
            queue.pause();
            showAutoDismissNotification('FreeTP: Transfer queue paused');
        })
    );

    // Resume queue
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.resumeQueue', () => {
            queue.resume();
            showAutoDismissNotification('FreeTP: Transfer queue resumed');
        })
    );

    // Clear queue
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.clearQueue', async () => {
            const confirm = await vscode.window.showWarningMessage(
                'Clear all pending transfers?',
                'Clear',
                'Cancel'
            );
            
            if (confirm === 'Clear') {
                queue.clear();
                showAutoDismissNotification('FreeTP: Transfer queue cleared');
            }
        })
    );
}
