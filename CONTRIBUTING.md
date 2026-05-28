# Contributing to FreeTP

Thank you for contributing to FreeTP! To keep the project clean, secure, and professional, we have established guidelines for local development, branch management, pull request standards, and our automated release pipeline.

---

## 🛠️ Local Development Setup

To compile and debug FreeTP on your local environment:

### Prerequisites
- [Node.js](https://nodejs.org/) (Version 20 or higher recommended)
- [VS Code](https://code.visualstudio.com/)

### Setup Instructions
1. **Clone the repository** and navigate to the directory:
   ```bash
   git clone https://github.com/your-username/FreeTP.git
   cd FreeTP
   ```
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Compile the extension**:
   - For a single compile run:
     ```bash
     npm run compile
     ```
   - For active development (automatically compiles TypeScript files as you save):
     ```bash
     npm run watch
     ```

### Debugging the Extension
1. Open the project root folder in VS Code.
2. Press **F5** (or go to `Run and Debug` in the sidebar and click **Run Extension**).
3. This opens a new **Extension Development Host** window of VS Code with your active FreeTP build loaded.
4. You can open any project inside the Development Host window and test FreeTP commands.
5. View debug output and logs in your primary VS Code's **Debug Console**.

---

## 🌿 Branching Model

Always develop features and fixes inside specialized tracking branches:
* **Feature Branches**: `feature/your-feature-name` (e.g., `feature/auto-disconnect`)
* **Bug Fix Branches**: `bugfix/your-fix-name` (e.g., `bugfix/subfolder-slash-mapping`)

> 🚫 **Important**: Never commit code directly to the `main` branch. All additions must arrive via a Pull Request (PR).

---

## 💬 Commit & Pull Request Standards

We use your Pull Request titles to automatically compile our release notes. High-quality titles make this process seamless.

### PR Title Standards
- **Use active, descriptive verbs**:
  - ❌ *Avoid vague titles*: `fixed some mapping stuff` or `upload code`
  -   *Use clear titles*: `Fix subfolder path mapping resolution for FTP uploads` or `Add idle inactivity auto-disconnect timer`
- **Reference Issues**: If the PR closes an issue, reference it at the bottom of your description (e.g., `Closes #42`).

---

## 🏷️ PR Labeling & Release Categorization

Our release notes are **fully automated** through GitHub Actions. Pull Requests merged into `main` are grouped into styled categories in the Release Changelog based on the **Labels** you attach to the PR.

Please apply the correct labels to your Pull Request on GitHub:

| Label | Category in Release Notes | Description |
| :--- | :--- | :--- |
| `feature` or `enhancement` | **🚀 New Features** | New capabilities, UI additions, settings, etc. |
| `bug` or `fix` | **🐛 Bug Fixes** | Bug fixes, stability improvements, crash repairs. |
| `documentation` or `docs` | **📝 Documentation** | Updates to README, tutorials, manuals, inline comments. |
| `maintenance` or `refactor` | **🔧 Maintenance & Refactoring** | Tooling upgrades, dependencies, internal cleanups. |
| `chore` or `ignore` | *Hidden / Excluded* | Things like minor typo fixes or internal builds that shouldn't clutter the user-facing changelog. |

---

## 🚀 Automated Release Pipeline

When a release version is ready:
1. Increment the version in `package.json` (e.g., to `"1.1.0"`).
2. Commit, tag your commit, and push it to GitHub:
   ```bash
   git tag v1.1.0
   git push origin main --tags
   ```
3. The GitHub Actions Release Workflow will trigger, automatically:
   - Check out the repository.
   - Run compilation tasks.
   - Package the extension into a `.vsix` file.
   - Create a GitHub Release and upload the `.vsix` as a downloadable asset.
   - Generate a beautiful, categorized Release Note showing all merged Pull Requests, commit details, and contributor credits based on PR labels!
