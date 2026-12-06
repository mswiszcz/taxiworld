FROM node:24.22.2-trixie

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    libgl1-mesa-dri libegl-mesa0 libgbm1 mesa-vulkan-drivers \
    libvulkan1 libegl1 libgles2 \
    libxcb-shm0 libx11-xcb1 libx11-6 libxcb1 libxext6 libxrandr2 libxcomposite1 libxcursor1 \
    libxdamage1 libxfixes3 libxi6 libgtk-3-0t64 libpangocairo-1.0-0 libpango-1.0-0 libatk1.0-0t64 \
    libcairo-gobject2 libcairo2 libgdk-pixbuf-2.0-0 libxrender1 libasound2t64 libfreetype6 \
    libfontconfig1 libdbus-1-3 libnss3 libnss3-tools libnspr4 libatk-bridge2.0-0t64 libdrm2 \
    libxkbcommon0 libatspi2.0-0t64 libcups2t64 libxshmfence1 fonts-noto-color-emoji fonts-freefont-ttf \
  && rm -rf /var/lib/apt/lists/*

RUN npm install -g agent-browser@0.39.0 \
  && HOME=/opt/agent-browser agent-browser install \
  && chmod -R a+rX /opt/agent-browser \
  && set -- /opt/agent-browser/.agent-browser/browsers/chrome-*/chrome \
  && [ "$#" -eq 1 ] && [ -x "$1" ] \
  && ln -s "$1" /usr/local/bin/chrome \
  && rm -rf /root/.npm

ENV AGENT_BROWSER_EXECUTABLE_PATH=/usr/local/bin/chrome
