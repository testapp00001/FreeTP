import * as vscode from 'vscode';
import { FtpQueue } from '../ftp/FtpQueue';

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
            vscode.window.showInformationMessage('FreeTP: Transfer queue paused');
        })
    );

    // Resume queue
    context.subscriptions.push(
        vscode.commands.registerCommand('freetp.resumeQueue', () => {
            queue.resume();
            vscode.window.showInformationMessage('FreeTP: Transfer queue resumed');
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
                vscode.window.showInformationMessage('FreeTP: Transfer queue cleared');
            }
        })
    );
}
