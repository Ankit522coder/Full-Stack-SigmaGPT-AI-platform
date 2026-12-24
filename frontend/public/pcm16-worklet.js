/* global AudioWorkletProcessor, registerProcessor */

const CHUNK_SAMPLE_COUNT = 2048;

class Pcm16Processor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.samples = new Int16Array(CHUNK_SAMPLE_COUNT);
        this.sampleCount = 0;
        this.port.onmessage = event => {
            if (event.data?.type === "flush") {
                this.flush();
                this.port.postMessage({ type: "flushed" });
            }
        };
    }

    process(inputs) {
        const input = inputs[0]?.[0];
        if (!input) return true;

        for (let index = 0; index < input.length; index += 1) {
            const sample = Math.max(-1, Math.min(1, input[index]));
            this.samples[this.sampleCount] = sample < 0 ? sample * 32768 : sample * 32767;
            this.sampleCount += 1;
            if (this.sampleCount === CHUNK_SAMPLE_COUNT) this.flush();
        }
        return true;
    }

    flush() {
        if (this.sampleCount === 0) return;
        const chunk = this.samples.slice(0, this.sampleCount);
        this.port.postMessage({ type: "pcm", buffer: chunk.buffer }, [chunk.buffer]);
        this.samples = new Int16Array(CHUNK_SAMPLE_COUNT);
        this.sampleCount = 0;
    }
}

registerProcessor("pcm16-processor", Pcm16Processor);
