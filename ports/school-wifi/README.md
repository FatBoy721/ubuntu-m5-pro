# School Wi-Fi (WPA2-Enterprise, username and password) on the M5 Pro

Ubuntu's 7.3.0-10-aurora kernel only joins home networks. This adds WPA2-Enterprise, including networks that offer PMF:

- `0001-linux-5515-wpa2-enterprise.patch`: the driver part of aurora-silicon/linux#5515, by its author (GPL-2.0).
- `0002-firmware-handshake-for-8021x.patch`: on top of it, the way macOS does it. wpa_supplicant does the login and gives
  the driver the resulting key (`set_pmk`), and the Wi-Fi firmware does the key exchange and PMF.
- `install.sh`: installs the built driver next to Ubuntu's own; `--undo` removes it.

Where it came from: static analysis of the macOS driver this Mac runs (`WLANACIAdapter`), for interoperability. The key
goes in command 0x30000, and connect TLV 391 makes the firmware forget cached keys. Without that TLV a wrong password
still joined after a good login.

Tested 2026-12-20 on a J714s with a test network (PEAP, CCMP, PMF optional, 802.11r on) and Ubuntu's own wpa_supplicant:

| test | result |
| --- | --- |
| joins | all with PMF, 0% loss, about 3 s, 37 to 44 MB/s |
| wrong password | refused; the right one joins afterwards |
| wrong server certificate or name | refused before the password step |
| WPA3-Personal | still works |

One 91-second deep sleep kept the connection. Not tested: a school network, rekey, roaming between access points, networks that require PMF. After a kernel update the
driver must be rebuilt.
