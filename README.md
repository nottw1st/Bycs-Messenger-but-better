# BycS Messenger

Inoffizieller deutschsprachiger Webclient für das iPad (und ggf. Windows). Die Startseite öffnet den Live-Client mit dem Matrix-JavaScript-SDK und dessen Rust-Verschlüsselung.

## Ausprobieren

Der Client ist direkt im Browser über [GitHub Pages](https://nottw1st.github.io/Bycs-Messenger-but-better/) erreichbar.

## Lokal starten

Mit Node.js 24 im Projektordner:

```sh
npm ci
npm run build
python -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Öffne `http://127.0.0.1:4173/`. Für das iPad muss der Inhalt von `dist/` auf einem vom Gerät erreichbaren HTTPS-Webserver liegen.

## Anbindung an ByCS

Der Live-Client startet den angebotenen Matrix-SSO-Flow. Nach der Rückkehr zur selben Adresse tauscht er das einmalige Login-Token gegen eine Sitzung ein. Mit „Auf diesem persönlichen Gerät angemeldet bleiben“ speichert der Browser die Sitzung über das Schließen des Tabs hinaus. Die Kryptodaten liegen gerätespezifisch in IndexedDB. Zum Beenden im Live-Client „Abmelden“ wählen.

Localhost und GitHub Pages haben getrennte Browserspeicher. Beim ersten Anmelden unter der veröffentlichten Adresse ist daher eine eigene Geräteverifizierung erforderlich.

Zur Gerätebestätigung mit einem bereits verifizierten Gerät die Zeichenfolge vergleichen. Der Client zeigt beigetretene Chats nach der Verifizierung an. Räume mit gesetzter Raum-PIN bleiben ausgeblendet. Das Senden ist auf verschlüsselte Räume mit Schreibberechtigung beschränkt.

Der Produktionsbuild und die Weiterleitung bis zur offiziellen ByCS-Anmeldemaske wurden geprüft. Der Test der Rückkehr aus dem Login, des Gerätevergleichs und einer verschlüsselten Nachricht zwischen zwei Geräten steht aus.

## Lizenz

Der Quellcode steht unter der [GNU Affero General Public License v3.0](LICENSE).
Die Glaslinse und ihre Gesten basieren auf [Untis-Pro](https://github.com/nottw1st/Untis-Pro/tree/9ad2f27).
Die Flaggen verwenden [Twemoji](https://github.com/twitter/twemoji) von Twitter, Inc. und weiteren Mitwirkenden ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). [Mozilla](https://github.com/mozilla/twemoji-colr) hat die Grafiken in eine Farbschrift umgewandelt und [TalkJS](https://github.com/talkjs/country-flag-emoji-polyfill) hat daraus die Flaggen-Schrift erstellt.
Für Abhängigkeiten gelten deren jeweilige Lizenzen. Das ByCS-Logo und die daraus abgeleiteten App-Icons unterliegen den Rechten ihrer jeweiligen Rechteinhaber.
