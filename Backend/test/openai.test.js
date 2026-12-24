import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import express from "express";
import chatRoutes from "../routes/chat.js";
import getOpenRouterResponse, {
    getAvailableModels,
    getDefaultModel,
    getModelDefinition,
    getOpenRouterResponseStream
} from "../utils/openai.js";

const listen = (server) => new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
});

const closeServer = (server) => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
});

test("lists the current default and all selectable models", () => {
    const modelIds = getAvailableModels().map(model => model.id);

    assert.equal(getDefaultModel(), "~recursive/flint-latest:free");
    assert.deepEqual(modelIds, [
        "~recursive/flint-latest:free",
        "recursive/flint-v1.1:free",
        "liquid/lfm-3-1.7b:free",
        "particle-ai/particle-1:free",
        "nvidia/nemotron-3.5-super-vl:free",
        "nvidia/nemotron-3.5-lightning:free"
    ]);
});

test("blocks models reported as unavailable, including configured defaults", () => {
    const previousModel = process.env.OPENROUTER_MODEL;
    const unavailableModels = [
        "scaledown/toolcall:free",
        "z-ai/glm-5.3:free",
        "~z-ai/glm-latest:free",
        "nvidia/nemotron-3-ultra-550b-a55b:free",
        "google/gemma-4-26b-a4b-it:free",
        "google/gemma-4-31b-it:free"
    ];

    try {
        for (const modelId of unavailableModels) {
            process.env.OPENROUTER_MODEL = modelId;
            assert.equal(getModelDefinition(modelId), undefined);
            assert.equal(getDefaultModel(), "~recursive/flint-latest:free");
            assert.equal(getAvailableModels().some(model => model.id === modelId), false);
        }
    } finally {
        if (previousModel === undefined) delete process.env.OPENROUTER_MODEL;
        else process.env.OPENROUTER_MODEL = previousModel;
    }
});

test("publishes model options and rejects unlisted chat models", async(t) => {
    const app = express();
    app.use(express.json());
    app.use("/api", (req, _res, next) => {
        req.user = { id: "test-user" };
        next();
    }, chatRoutes);

    const server = createServer(app);
    await listen(server);
    t.after(() => closeServer(server));

    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
    const modelsResponse = await fetch(`${baseUrl}/models`);
    const modelsResult = await modelsResponse.json();
    assert.equal(modelsResponse.status, 200);
    assert.equal(modelsResult.defaultModel, "~recursive/flint-latest:free");
    assert.ok(modelsResult.models.some(model => model.id === "recursive/flint-v1.1:free"));

    const invalidModelResponse = await fetch(`${baseUrl}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId: "test-thread", message: "Hello", model: "not-allowed" })
    });
    assert.equal(invalidModelResponse.status, 400);
    assert.deepEqual(await invalidModelResponse.json(), { error: "Unsupported model" });
});

test("sends the selected supported model with reasoning enabled", async(t) => {
    const previousKey = process.env.OPENROUTER_API_KEY;
    const previousFetch = globalThis.fetch;
    const requests = [];
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    globalThis.fetch = async(_url, options) => {
        requests.push(JSON.parse(options.body));
        return {
            ok: true,
            json: async() => ({
                choices: [{ message: { content: "Hello" } }]
            })
        };
    };

    t.after(() => {
        globalThis.fetch = previousFetch;
        if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
        else process.env.OPENROUTER_API_KEY = previousKey;
    });

    await getOpenRouterResponse([{ role: "user", content: "Hi" }], "recursive/flint-v1.1:free");

    assert.equal(requests[0].model, "recursive/flint-v1.1:free");
    assert.deepEqual(requests[0].reasoning, { enabled: true });
});

test("streams response content and reasoning details from OpenRouter", async(t) => {
    const previousKey = process.env.OPENROUTER_API_KEY;
    const previousFetch = globalThis.fetch;
    let requestBody;
    const chunks = [
        { choices: [{ delta: { content: "Hello", reasoning_details: [{ type: "reasoning", text: "A" }] } }] },
        { choices: [{ delta: { content: " there", reasoning_details: [{ type: "reasoning", text: "B" }] } }] }
    ];
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    globalThis.fetch = async(_url, options) => {
        requestBody = JSON.parse(options.body);
        const events = chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n";
        return new Response(events, { headers: { "Content-Type": "text/event-stream" } });
    };

    t.after(() => {
        globalThis.fetch = previousFetch;
        if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
        else process.env.OPENROUTER_API_KEY = previousKey;
    });

    const tokens = [];
    const result = await getOpenRouterResponseStream(
        [{ role: "user", content: "Hi" }],
        "recursive/flint-v1.1:free",
        token => tokens.push(token)
    );

    assert.equal(requestBody.stream, true);
    assert.deepEqual(tokens, ["Hello", " there"]);
    assert.equal(result.content, "Hello there");
    assert.deepEqual(result.reasoning_details, [
        { type: "reasoning", text: "A" },
        { type: "reasoning", text: "B" }
    ]);
});
