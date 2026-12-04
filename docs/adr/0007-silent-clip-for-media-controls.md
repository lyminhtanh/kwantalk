# Play a near-silent clip so Chrome shows lock-screen controls

Chrome shows system media controls only for real media elements, and speech synthesis is not one. While a lesson plays, the app loops a 10 second clip with one bit of noise and sets Media Session metadata and handlers, so the lock screen and headset buttons control the lesson. The clip is generated in code, plays only while a lesson plays, and costs a little battery. It is a workaround, so if Chrome gains controls for speech synthesis it should be removed. Whether it also keeps playback alive when the screen locks is untested.
