"""Generate only the two short notification cues. Background music is licensed full recordings."""
from pathlib import Path
import math, wave, array

OUT = Path(__file__).resolve().parents[1] / 'android/app/src/main/res/raw'
OUT.mkdir(parents=True, exist_ok=True)
RATE = 22050
def write(name, seconds, sample):
    samples = array.array('h', (int(max(-.85, min(.85, sample(i / RATE))) * 32767) for i in range(int(seconds * RATE))))
    with wave.open(str(OUT / (name + '.wav')), 'wb') as stream:
        stream.setnchannels(1); stream.setsampwidth(2); stream.setframerate(RATE); stream.writeframes(samples.tobytes())

write('focus_bell',2.4,lambda t:.4*min(1,t/.01)*math.exp(-2*t)*(math.sin(2*math.pi*660*t)+.2*math.sin(2*math.pi*1320*t)))
write('focus_digital',1.2,lambda t: .24*math.sin(2*math.pi*(784 if t<.6 else 1046.5)*t)*min(1,(t%.6)/.02)*max(0,1-(t%.6)/.35))
print('Generated two notification cues.')
