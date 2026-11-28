# Librerías de Chromium en una carpeta de usuario, para máquinas donde no se pueden instalar en el sistema.
R=$HOME/.cache/brlibs/root
export LD_LIBRARY_PATH=$R/usr/lib/x86_64-linux-gnu:$R/lib/x86_64-linux-gnu FONTCONFIG_PATH=$R/etc/fonts FONTCONFIG_FILE=$R/etc/fonts/fonts.conf
