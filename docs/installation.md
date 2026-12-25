# Installation

There are two ways to get Music Writer:

- **[Install the package](#install-the-package)** for your system. This is the normal way: the app gets an icon, opens with a double-click and needs no terminal.
- **[Run it from the source code](#run-from-the-source-code)**, if you want to change the app or try the latest version of the code.

Music Writer needs no internet connection and no account, either to install or to use.

## Install the package

Download the file for your system from the **Releases** page of the GitHub repository (on the right of the main page).

| System | File |
|---|---|
| Windows 10 and 11 (64-bit) | `Music-Writer-setup.exe` |
| macOS on Apple Silicon (M1 and later) | `Music-Writer-arm64.dmg` |
| macOS on Intel | `Music-Writer-x64.dmg` |
| Linux (Ubuntu, Debian, Mint…) | `Music-Writer-amd64.deb` |
| Linux (any distribution) | `Music-Writer.AppImage` |

The packages are **not signed**, because a signing certificate costs money every year. The first time you open the app, your system warns you that the developer is unknown; the steps below show how to get past the warning. You only need to do it once.

So far I have tried the Windows package on a clean installation. The macOS and Linux packages are built automatically and have not yet been tried on clean machines: if something goes wrong there, please open an issue.

### Windows

1. Double-click `Music-Writer-setup.exe`.
2. If SmartScreen says "Windows protected your PC", click **More info**, then **Run anyway**.
3. The installer shows the licence, then lets you choose the folder. Administrator rights are not needed: the app is installed for your user only.
4. At the end you find **Music Writer** on the desktop and in the Start menu.

`.mwr` documents now open in Music Writer with a double-click.

**Uninstall:** Settings → Apps → Installed apps → Music Writer → Uninstall.

### macOS

1. Double-click the `.dmg` file. A window opens with the Music Writer icon.
2. Drag **Music Writer** into the **Applications** folder.
3. The first time, open Applications, **right-click** Music Writer and choose **Open**, then **Open** again in the dialog. (A plain double-click only shows a warning the first time.)
4. If macOS still refuses, open **System Settings → Privacy & Security**, scroll down to the message about Music Writer and click **Open Anyway**.

From then on it opens normally from Launchpad, Spotlight or the Dock.

Not sure which file you need? Apple menu → **About This Mac**: if the chip is "Apple M…", take `arm64`; if it says "Intel", take `x64`.

**Uninstall:** drag Music Writer from Applications to the Trash.

### Linux: .deb package

For Ubuntu, Debian, Linux Mint and other distributions based on them:

```sh
sudo apt install ./Music-Writer-amd64.deb
```

Music Writer then appears among your applications. **Uninstall:** `sudo apt remove music-writer`.

### Linux: AppImage

An AppImage runs without being installed:

```sh
chmod +x Music-Writer.AppImage
./Music-Writer.AppImage
```

Most file managers can do the same: right-click the file → Properties → Permissions → "Allow executing file as program", then double-click it.

If it does not start, your system may be missing FUSE version 2. On Ubuntu 22.04 and later: `sudo apt install libfuse2` (on Ubuntu 24.04 the package is called `libfuse2t64`).

**Uninstall:** delete the file.

### After installing

Your documents are ordinary `.mwr` files, saved wherever you choose. Uninstalling the app does not delete them. To learn how to use the app, see [getting-started.md](getting-started.md).

## Run from the source code

This is for people who want to change the app or follow its development. You need a terminal, [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) **22.18 or later** (the current LTS version is fine).

### 1. Install Node.js and Git

**Windows.** Download the LTS installer from [nodejs.org](https://nodejs.org/) and Git from [git-scm.com](https://git-scm.com/), or in PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Git.Git
```

Close and reopen the terminal afterwards, so it finds the new commands.

**macOS.** Install the LTS version from [nodejs.org](https://nodejs.org/), or with [Homebrew](https://brew.sh/): `brew install node git`. Git also comes with the Xcode command-line tools (`xcode-select --install`).

**Linux.** The Node.js in your distribution's repositories is often too old. Use the [official instructions](https://nodejs.org/en/download) (for example with `nvm`), then install Git with your package manager, such as `sudo apt install git`.

Check the versions:

```sh
node --version    # v22.18.0 or later
git --version
```

### 2. Get the code and start the app

```sh
git clone <repository URL>
cd music-writer
npm install
npm run dev
```

`npm install` downloads the dependencies; the first time it also needs a few minutes for Electron. `npm run dev` opens the app, and reloads it whenever you change the code. Close the window or press `Ctrl+C` in the terminal to stop it.

If the app does not start the first time because Electron is missing, run `npx install-electron --no` and try again.

### 3. Other useful commands

| Command | What it does |
|---|---|
| `npm run build` | builds the app into `out/` |
| `npm run check` | every check: types, lint, format, unit, end-to-end and image tests, licences |
| `npm run package` | builds the installable package for the system you are on, in `release/` |

`npm run package` makes the same kind of file you would download from the releases page: on Windows the `setup.exe`, on macOS the two `.dmg` files, on Linux the `.AppImage` and the `.deb`. Each system can only build its own packages.

More about working on the code is in [CONTRIBUTING.md](../CONTRIBUTING.md).
