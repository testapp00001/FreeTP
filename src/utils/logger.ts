import * as vscode from 'vscode';

/**
 * Logger utility for FreeTP extension
 */
class Logger {
    private outputChannel: vscode.OutputChannel;

    constructor() {
        this.outputChannel = vscode.window.createOutputChannel('FreeTP');
    }

    private formatMessage(level: string, message: string): string {
        const timestamp = new Date().toISOString();
        return `[${timestamp}] [${level}] ${message}`;
    }

    info(message: string): void {
        const formatted = this.formatMessage('INFO', message);
        this.outputChannel.appendLine(formatted);
        console.log(formatted);
    }

    warn(message: string): void {
        const formatted = this.formatMessage('WARN', message);
        this.outputChannel.appendLine(formatted);
        console.warn(formatted);
    }

    error(message: string, error?: Error): void {
        let formatted = this.formatMessage('ERROR', message);
        if (error) {
            formatted += `\n  ${error.message}`;
            if (error.stack) {
                formatted += `\n  ${error.stack}`;
            }
        }
        this.outputChannel.appendLine(formatted);
        console.error(formatted);
    }

    debug(message: string): void {
        const formatted = this.formatMessage('DEBUG', message);
        this.outputChannel.appendLine(formatted);
    }

    show(): void {
        this.outputChannel.show();
    }

    dispose(): void {
        this.outputChannel.dispose();
    }
}

export const logger = new Logger();
