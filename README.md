# Sobremesa

Convierte de uno a cuatro teléfonos en mandos de teclado para un PC Linux. El PC sirve el panel, los mandos y sus QR por el mismo puerto. Una vez instaladas las dependencias se puede jugar sin internet.

## Arrancar en Manjaro

Desde la carpeta del proyecto, con Python 3.11 o posterior, instala el servicio. La distribución incluye la interfaz compilada en `dist/`.

```sh
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

Carga el módulo del teclado virtual y comprueba el acceso desde tu sesión de escritorio.

```sh
sudo modprobe uinput
ls -l /dev/uinput
test -w /dev/uinput && echo "Teclado disponible"
```

Si el dispositivo existe y falta permiso de escritura, esta regla de udev concede acceso al usuario de la sesión local activa. Para cargar el módulo después de reiniciar, añade también el archivo de modules-load.

```sh
echo 'SUBSYSTEM=="misc", KERNEL=="uinput", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/70-sobremesa-uinput.rules
echo uinput | sudo tee /etc/modules-load.d/sobremesa.conf
sudo udevadm control --reload-rules
sudo udevadm trigger --action=add --subsystem-match=misc --sysname-match=uinput
sudo udevadm settle
test -w /dev/uinput && echo "Teclado disponible"
```

Arranca el servicio como tu usuario y abre <http://localhost:8080> en el PC.

```sh
.venv/bin/python server.py
```

Al arrancar, Sobremesa intenta crear el teclado. Si falla, el panel muestra el diagnóstico y sigue permitiendo configurar perfiles y distribuciones. Tras habilitar el dispositivo, reinicia el servicio. [Documentación del kernel sobre uinput](https://docs.kernel.org/input/uinput.html)

## Escribir desde dos teléfonos

1. Conecta los teléfonos y el PC a la misma red doméstica. El perfil inicial **Prueba de texto** habilita J1 y J2.
2. Selecciona J1 en el PC y escanea su QR desde el primer teléfono. Repite con J2 en el segundo. También puedes abrir la dirección que muestra el panel e introducir el código del puesto. Cada puesto admite un teléfono a la vez.
3. Gira los teléfonos a horizontal y enfoca un documento vacío en el PC. Toca brevemente el botón **A** de J1 y luego el **A** de J2. Tras diez rondas debe aparecer `abababababababababab`.
4. Para configurar un emulador, crea un perfil desde el panel y consulta su mapa de teclas. Pulsa **Pausar mandos** antes de cambiar de aplicación. Reanúdalos cuando estés listo para jugar.

Si el QR anuncia la IP de una VPN o de otra interfaz, consulta `ip -4 addr` y arranca con la IP Wi-Fi del PC, por ejemplo `MANDOS_IP=192.168.1.25 .venv/bin/python server.py`. Puedes cambiar el puerto con `PORT=8081`. El PC debe admitir conexiones TCP al puerto elegido desde la red de los teléfonos. Los códigos cambian al reiniciar el servicio.

## Invitar desde un mando

Abre **☰ → Invitar jugador**. Al abrir el menú se sueltan el joystick y los botones de tu mando. Los demás pueden seguir jugando.

- Se selecciona el primer puesto libre. Puedes elegir otro tocando su número. El invitado puede escanear el QR o abrir la dirección que aparece a su lado e introducir el código.
- Si J1 y J2 están ocupados, toca **Habilitar J3 e invitar**. El panel del PC reflejará el cambio. Cuando aparezca **J3 conectado**, ese jugador también podrá invitar a J4.
- Si dos mandos muestran el mismo QR, el primero en conectarse ocupa el puesto. Con cuatro jugadores verás **La sala está completa** hasta que alguien se desconecte.

## Personalizar la pantalla

En **☰ → Pantalla**, toca una miniatura para elegir **Glaciar** (inicial), **Arcade**, **Jardín**, **Duna**, **Malva**, **Minimalista**, **Neón**, **Contraste** u **OLED**. El selector **Tema** permite seguir al **Sistema** o fijar **Día** o **Noche**. El navegador recuerda ambas preferencias para esa dirección, incluso si cambias de puesto. El estilo conserva el tamaño y la posición de los controles.

En **☰ → Diseño del mando** puedes activar una paleta de colores propia, cambiar la forma de los botones, ajustar opacidad, grosor de borde y tamaño de letra, ocultar controles que no uses y mostrar en cada botón la tecla real asignada en el perfil. Todo esto se recuerda en el navegador del teléfono.

Gira el teléfono a horizontal y toca **Entrar en pantalla completa**. Para salir, vuelve a **Pantalla** o usa el gesto del navegador. Si el navegador rechaza la solicitud, toca **Volver al mando** para seguir jugando. Desde esa misma pantalla puedes activar **Mantener pantalla encendida** (requiere HTTPS o localhost) y **Bloquear horizontal en pantalla completa** si el navegador lo permite.

## Ajustar y comprobar los mandos

- En el panel del PC, **Entrada** permite usar el teclado o crear cuatro mandos virtuales independientes (`Sobremesa J1` a `Sobremesa J4`). Si el juego acepta mandos físicos, selecciona uno distinto por jugador dentro del juego. Puede ser necesario volver a abrirlo después de cambiar el tipo de entrada.
- **Protección de toques** mantiene las pulsaciones y las sueltas rápidas durante un mínimo de 25 ms por defecto para que un juego que lee el teclado o mando una vez por fotograma pueda detectarlas. La primera pulsación y el movimiento empiezan inmediatamente. Puedes usar 0 ms para entrada directa o aumentar a 35 ms para juegos que leen a 30 fotogramas por segundo.
- Arrastra el joystick con un pulgar para moverte en ocho direcciones. Al soltarlo o volver al centro se detiene el movimiento. Puedes mantener un botón de acción con el otro pulgar. Los rellenos muestran el estado de cada control. Para probar los cuatro puestos, configura cuatro jugadores y mantén la diagonal de J1 mientras J2–J4 pulsan y sueltan sus botones.
- Con una tecla mantenida, corta el Wi-Fi de ese teléfono. El servicio la libera al cerrar la conexión o al pasar cinco segundos sin recibir mensajes. En modo teclado, si otro jugador tiene asignada la misma tecla y la mantiene, las pulsaciones se fusionan. Asigna teclas distintas a cada jugador o utiliza mandos independientes.
- Abre **☰ → Editar distribución** en un teléfono. Arrastra el joystick o un botón para moverlo y usa ↘ para cambiar su tamaño. **Restaurar distribución** recupera el diseño inicial en el editor. **Guardar** aplica los cambios al puesto y perfil actuales. **Cancelar** recupera el último diseño guardado.
- En **☰ → Ajustes de juego** hay diseños predefinidos (**Clásico**, **Compacto**, **Pulgares** y **Zurdo**) y una escala general. También puedes regular la zona muerta y las diagonales del joystick, activar el joystick flotante, ampliar el área táctil, cambiar de botón al deslizar el dedo, vibrar al pulsar y elegir qué botones usan turbo y a qué velocidad. Cada botón turbo comienza su propio ciclo al tocarlo.
- Conecta otro teléfono al mismo puesto para comprobar su distribución. Los perfiles se guardan en `~/.config/sobremesa/profiles.json` o bajo `XDG_CONFIG_HOME`.
- Desde **☰ → Medir latencia**, juega durante un minuto y vuelve al menú. El resultado incluye el percentil 95 de los tiempos de ida y vuelta, el número de confirmaciones y el porcentaje de eventos confirmados en menos de 50 ms. Mide el tiempo de comunicación y procesamiento del servidor. Los toques protegidos pueden necesitar esperar a que termine la pulsación anterior. El objetivo en la Wi-Fi familiar es al menos el 95 % por debajo de 50 ms.

## Desarrollo

Para recompilar el cliente con Node.js 22 o posterior:

```sh
npm install
npm run build
```

Para ejecutar las pruebas de integración con un teclado de registro en memoria:

```sh
.venv/bin/python -m pip install httpx
.venv/bin/python -m unittest discover -s tests -v
```
