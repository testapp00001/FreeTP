import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import ignore, { Ignore } from 'ignore';
import { getWorkspaceRoot } from '../utils/fileUtils';
import { logger } from '../utils/logger';

const IGNORE_FILE_NAME = '.ftpignore';

/**
 * Manages ignore patterns for FTP operations
 */
export class IgnoreManager {
    private static instance: IgnoreManager;
    private ignoreInstance: Ignore;
    private ignoreFilePath: string | null = null;
    private fileWatcher: vscode.FileSystemWatcher | null = null;

    private constructor() {
        this.ignoreInstance = ignore();
        this.loadDefaultPatterns();
    }

    static getInstance(): IgnoreManager {
        if (!IgnoreManager.instance) {
            IgnoreManager.instance = new IgnoreManager();
        }
        return IgnoreManager.instance;
    }

    /**
     * Initialize and load ignore patterns
     */
    async initialize(): Promise<void> {
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            return;
        }

        this.ignoreFilePath = path.join(workspaceRoot, IGNORE_FILE_NAME);
        await this.reload();

        // Watch for changes
        this.fileWatcher = vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(workspaceRoot, IGNORE_FILE_NAME)
        );
        this.fileWatcher.onDidChange(() => this.reload());
        this.fileWatcher.onDidCreate(() => this.reload());
        this.fileWatcher.onDidDelete(() => this.reload());
    }

    /**
     * Load default ignore patterns from settings
     */
    private loadDefaultPatterns(): void {
        const config = vscode.workspace.getConfiguration('freetp');
        const defaultPatterns = config.get<string[]>('defaultIgnorePatterns', [
            'node_modules',
            '.git',
            '.DS_Store',
            'Thumbs.db',
            '*.log',
            '.vscode/ftpconfig.json'
        ]);

        this.ignoreInstance = ignore();
        this.ignoreInstance.add(defaultPatterns);
    }

    /**
     * Reload ignore patterns
     */
    async reload(): Promise<void> {
        this.loadDefaultPatterns();

        if (this.ignoreFilePath && fs.existsSync(this.ignoreFilePath)) {
            try {
                const content = await fs.promises.readFile(this.ignoreFilePath, 'utf-8');
                const patterns = content
                    .split('\n')
                    .map(line => line.trim())
                    .filter(line => line && !line.startsWith('#'));
                
                this.ignoreInstance.add(patterns);
                logger.info(`Loaded ${patterns.length} patterns from ${IGNORE_FILE_NAME}`);
            } catch (error) {
                logger.error('Failed to load ignore file', error as Error);
            }
        }
    }

    /**
     * Check if path should be ignored
     */
    isIgnored(relativePath: string): boolean {
        // Normalize path separators
        const normalized = relativePath.replace(/\\/g, '/');
        return this.ignoreInstance.ignores(normalized);
    }

    /**
     * Filter paths, removing ignored ones
     */
    filter(paths: string[]): string[] {
        return paths.filter(p => !this.isIgnored(p));
    }

    /**
     * Add pattern to ignore file
     */
    async addPattern(pattern: string): Promise<void> {
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            return;
        }

        const filePath = path.join(workspaceRoot, IGNORE_FILE_NAME);
        
        let content = '';
        if (fs.existsSync(filePath)) {
            content = await fs.promises.readFile(filePath, 'utf-8');
        }

        // Add pattern if not already present
        const patterns = content.split('\n').map(l => l.trim());
        if (!patterns.includes(pattern)) {
            content = content.trim() + '\n' + pattern + '\n';
            await fs.promises.writeFile(filePath, content, 'utf-8');
            logger.info(`Added pattern to ${IGNORE_FILE_NAME}: ${pattern}`);
        }
    }

    /**
     * Get all current patterns
     */
    getPatterns(): string[] {
        // Return default patterns
        const config = vscode.workspace.getConfiguration('freetp');
        return config.get<string[]>('defaultIgnorePatterns', []);
    }

    /**
     * Create default .ftpignore file
     */
    async createIgnoreFile(): Promise<void> {
        const workspaceRoot = getWorkspaceRoot();
        if (!workspaceRoot) {
            throw new Error('No workspace folder open');
        }

        const filePath = path.join(workspaceRoot, IGNORE_FILE_NAME);
        
        if (fs.existsSync(filePath)) {
            const overwrite = await vscode.window.showWarningMessage(
                '.ftpignore file already exists. Overwrite?',
                'Yes', 'No'
            );
            if (overwrite !== 'Yes') {
                return;
            }
        }

        const content = `# FreeTP Ignore File
# Patterns in this file will be ignored during FTP operations
# Uses gitignore syntax

# Dependencies
node_modules/
vendor/
bower_components/

# Version control
.git/
.svn/
.hg/

# IDE/Editor
.idea/
.vscode/
*.swp
*.swo
*~

# OS files
.DS_Store
Thumbs.db

# Build artifacts
dist/
build/
out/
*.log

# Config files with sensitive data
.env
.env.local
.vscode/ftpconfig.json
`;

        await fs.promises.writeFile(filePath, content, 'utf-8');
        logger.info(`Created ${IGNORE_FILE_NAME}`);
        
        // Open the file
        const doc = await vscode.workspace.openTextDocument(filePath);
        await vscode.window.showTextDocument(doc);
    }

    dispose(): void {
        if (this.fileWatcher) {
            this.fileWatcher.dispose();
        }
    }
}
