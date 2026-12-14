[linux]
up: brew-up uv-up llm-up agent-skills

[macos]
up: brew-up uv-up cask-up llm-up agent-skills

llm-up:
    #!/usr/bin/env bash
    llm install llm-openrouter
    llm install llm-fragments-pdf
    llm install llm-fragments-site-text
    llm install git+https://gitlab.com/blakejc/llm-tools-datetime.git
    llm install git+https://gitlab.com/blakejc/llm-tools-codex-connector.git

# Install mq and Herdr skills for Pi.
agent-skills:
    npx skills add harehare/mq --skill processing-markdown --skill web-scraping --global --agent pi
    npx skills add herdrdev/herdr --skill herdr --global --agent pi

# Link local herdr plugins and install the GitHub one. Idempotent.
herdr-plugins:
    #!/usr/bin/env bash
    # herdr's plugins.json is generated per machine with absolute paths; not tracked.
    set -euo pipefail
    registry="$HOME/.config/herdr/plugins.json"

    registered_root() {
      [ -f "$registry" ] || return 0
      jq -r --arg id "$1" '.[] | select(.plugin_id == $id) | .plugin_root' "$registry"
    }

    for name in pi-reload session-transfer tab-status gitview; do
      dir="$HOME/.config/herdr/plugins/$name"
      id=$(sed -n 's/^id *= *"\(.*\)"/\1/p' "$dir/herdr-plugin.toml" | head -1)
      if [ "$(registered_root "$id")" = "$dir" ]; then
        echo "$id: already linked"
      else
        herdr plugin link "$dir"
      fi
    done

    nvim_root=$(registered_root chmarax.herdr-nvim)
    if [ -n "$nvim_root" ] && [ -f "$nvim_root/herdr-plugin.toml" ]; then
      echo "chmarax.herdr-nvim: already installed"
    else
      herdr plugin install ChmaraX/herdr-nvim --ref 2905408e1985db1a319b466ba9873f40e29f5e7a --yes
    fi

# Directories where I commonly add new files; `just add-dirs` stages them.
add_dirs := ".gitalias .agents .config/nvim .pi/agent/extensions"

add-dirs:
    git --git-dir="$HOME/.dotfiles/" --work-tree="$HOME" add {{ add_dirs }}

add: add-dirs

brew-up:
    ./.install.sh --brew-packages

[macos]
cask-up:
    ./.install.sh --brew-casks

uv-up:
    ./.install.sh --uv-packages

[linux]
apt-up:
    #!/usr/bin/env bash
    sudo apt update
    while IFS= read -r item; do
        [ -z "$item" ] && continue
        echo "Installing ${item}..."
        sudo apt install -y "${item}"
    done < ~/.listapt

[linux]
spotify-up:
    #!/usr/bin/env bash
    curl -sS https://download.spotify.com/debian/pubkey_5384CE82BA52C83A.asc | sudo gpg --dearmor --yes -o /etc/apt/trusted.gpg.d/spotify.gpg
    echo "deb https://repository.spotify.com stable non-free" | sudo tee /etc/apt/sources.list.d/spotify.list
    sudo apt-get update && sudo apt-get install spotify-client

[linux]
write-up:
    #!/usr/bin/env bash
    TMPDIR=$(mktemp -d)
    cd "$TMPDIR"
    wget -O write-latest.tar.gz https://www.styluslabs.com/download/write-tgz
    mkdir -p "$HOME/.local/opt"
    mv write-latest.tar.gz "$HOME/.local/opt"
    cd "$HOME/.local/opt"
    tar xzfv write-latest.tar.gz
    rm -f write-latest.tar.gz
    sudo "$HOME/.local/opt/Write/setup.sh"
    xdg-mime default Write.desktop image/svg+xml

[linux]
install-font font="JetBrainsMono":
    #!/usr/bin/env bash
    set -e
    shopt -s nullglob
    # Source
    # https://dev.to/pulkitsingh/install-nerd-fonts-or-any-fonts-easily-in-linux-2e3l
    #
    # Added my own tweaks:
    # * Safe exit if the download fails
    # * Specialise to getting releases from https://github.com/ryanoasis/nerd-fonts/releases
    # * Remove sudo, install to local fonts dir instead

    VERSION=$(git hub release view --json tagName --repo ryanoasis/nerd-fonts --jq .tagName)

    # Create a temporary directory
    TEMP_DIR=$(mktemp -d)

    # Download the font zip file
    if ! wget -O "$TEMP_DIR/font.zip" "https://github.com/ryanoasis/nerd-fonts/releases/download/$VERSION/{{ font }}.zip"; then
        echo "Failed download"
        rm -rf "$TEMP_DIR"
        exit 1
    fi

    # Unzip the font file
    unzip "$TEMP_DIR/font.zip" -d "$TEMP_DIR" > /dev/null 2>&1

    # Move the font files to the system fonts directory
    FONTS_DIR="${HOME}/.local/share/fonts"
    mkdir -p "${FONTS_DIR}"
    mv "$TEMP_DIR"/*.{ttf,otf} "${FONTS_DIR}"

    # Update the font cache
    fc-cache -f -v > /dev/null 2>&1

    # Clean up
    rm -rf "$TEMP_DIR"

    echo "Fonts installed successfully!"

[linux]
purge-snap:
    #!/usr/bin/env bash
    for i in $(seq 10); do echo "attempt $i" && for j in $(snap list | awk '{print $1}' | tail -n +2); do sudo snap remove --purge $j; done; done
    sudo apt remove -y --purge snapd
    sudo add-apt-repository -y ppa:mozillateam/ppa
    sudo apt update && sudo apt install -y firefox-esr

focus:
    #!/usr/bin/env python
    import argparse
    import os
    import time

    def parse_args():
        parser = argparse.ArgumentParser(description="Breathing exercise utility.")
        parser.add_argument(
            "n_cycles",
            nargs="?",
            type=int,
            default=1,
            help="Number of breathing cycles.",
        )
        parser.add_argument(
            "duration",
            nargs="?",
            type=int,
            default=3,
            help="Duration of each phase",
        )
        return parser.parse_args()

    def clear_screen():
        if os.name == "nt":
            os.system("cls")
        else:
            os.system("clear")

    def text_phase(duration, phase):
        padding = (6 - len(phase)) * " "
        print(f"{phase}{padding} ", end="", flush=True)
        for _ in range(duration):
            print(".", end="", flush=True)
            time.sleep(1)
        print()

    def main():
        args = parse_args()

        n_cycles = args.n_cycles
        duration = args.duration
        clear = args.n_cycles > 1
        if clear:
            clear_screen()

        for i in range(n_cycles):
            if clear:
                print(f"\n{i+1} / {n_cycles}")
            text_phase(duration, "Inhale")
            text_phase(duration, "Hold")
            text_phase(duration, "Exhale")
            text_phase(duration, "Focus")

        if clear:
            clear_screen()

    if __name__ == "__main__":
        main()

# https://www.digitalocean.com/community/tutorials/how-to-install-and-use-docker-on-ubuntu-20-04
[linux]
docker-up:
    #!/usr/bin/env bash
    sudo apt install ca-certificates curl gnupg
    sudo install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    sudo chmod a+r /etc/apt/keyrings/docker.gpg
    echo \
      "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
      $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
      sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
    sudo apt update
    sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    sudo usermod -aG docker ${USER}
    echo "sudo requirement for docker will be dropped on the next reboot"

# Fix zsh compinit insecure directories warning
[macos]
compaudit-fix:
    #!/usr/bin/env bash
    set -e
    chmod g-w \
        /opt/homebrew/opt/git/share/zsh \
        /opt/homebrew/opt/git/share/zsh/site-functions \
        /opt/homebrew/share/zsh \
        /opt/homebrew/share/zsh/site-functions
    echo "Fixed zsh compinit insecure directories"

_backup-dotfiles:
    #!/usr/bin/env bash
    BACKUP_DIR="$HOME/.config-backup"
    mkdir -p "$BACKUP_DIR"
    git --git-dir="$HOME/.dotfiles/" --work-tree="$HOME" checkout 2>&1 | grep -E "^\s+\." | awk '{print $1}' | while read -r file; do
      mkdir -p "$BACKUP_DIR/$(dirname "$file")"
      mv "$file" "$BACKUP_DIR/$file"
    done

deploy-dotfiles:
    git dotfiles checkout

deploy-dotfiles-safe: _backup-dotfiles deploy-dotfiles

deploy-dotfiles-unsafe:
    git dotfiles checkout --force
