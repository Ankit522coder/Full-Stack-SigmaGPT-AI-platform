import "dotenv/config";

const DEFAULT_MODEL = "~recursive/flint-latest:free";
const UNAVAILABLE_MODEL_IDS = new Set([
    "scaledown/toolcall:free",
    "z-ai/glm-5.3:free",
    "~z-ai/glm-latest:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-26b-a4b-it:free",
    "google/gemma-4-31b-it:free"
]);

const MODEL_OPTIONS = [
    { id: DEFAULT_MODEL, name: "Recursive: Flint Latest" },
    { id: "recursive/flint-v1.1:free", name: "Recursive: Flint 1.1" },
    { id: "liquid/lfm-3-1.7b:free", name: "LiquidAI: LFM3-1.7B" },
    { id: "particle-ai/particle-1:free", name: "Particle AI: Particle-1" },
    { id: "nvidia/nemotron-3.5-super-vl:free", name: "NVIDIA: Nemotron 3.5 Super VL" },
    { id: "nvidia/nemotron-3.5-lightning:free", name: "NVIDIA: Nemotron 3.5 Lightning" }
];

export const getDefaultModel = () => {
    const configuredModel = process.env.OPENROUTER_MODEL;
    return configuredModel && !UNAVAILABLE_MODEL_IDS.has(configuredModel)
        ? configuredModel
        : DEFAULT_MODEL;
};

export const getModelDefinition = (modelId) => {
    if (UNAVAILABLE_MODEL_IDS.has(modelId)) return undefined;

    const option = MODEL_OPTIONS.find(model => model.id === modelId);
    if (option) return option;

    if (process.env.OPENROUTER_MODEL && modelId === process.env.OPENROUTER_MODEL) {
        return { id: modelId, name: `Configured model (${modelId})`, supportsReasoning: true };
    }

    return undefined;
};

export const getAvailableModels = () => {
    const models = [...MODEL_OPTIONS];
    const configuredModel = getDefaultModel();
    if (!models.some(model => model.id === configuredModel)) {
        models.unshift(getModelDefinition(configuredModel));
    }
    return models;
};

const getOpenRouterResponse = async(messages, modelId = getDefaultModel()) => {
    if (!process.env.OPENROUTER_API_KEY) {
        throw new Error("OPENROUTER_API_KEY is not configured");
    }

    const model = getModelDefinition(modelId);
    if (!model) {
        throw new Error("Unsupported model");
    }

    const requestBody = {
        model: model.id,
        messages,
        reasoning: { enabled: true }
    };

    const options = {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`
        },
        body: JSON.stringify(requestBody)
    };

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", options);
    const data = await response.json();

    if (!response.ok) {
        const apiError = data?.error || {};
        const metadata = apiError.metadata || {};
        const providerDetails = metadata.raw;
        const requestId = response.headers.get("x-openrouter-request-id");
        const details = [
            apiError.message || "OpenRouter request failed",
            metadata.provider_name && `Provider: ${metadata.provider_name}`,
            metadata.provider_code && `Provider code: ${metadata.provider_code}`,
            providerDetails && `Provider details: ${
                typeof providerDetails === "string" ? providerDetails : JSON.stringify(providerDetails)
            }`,
            apiError.code && `OpenRouter code: ${apiError.code}`,
            requestId && `Request ID: ${requestId}`
        ].filter(Boolean);

        throw new Error(details.join(" | "));
    }

    const assistantMessage = data?.choices?.[0]?.message;
    const reply = assistantMessage?.content;
    if (!reply) {
        throw new Error("OpenRouter returned an empty response");
    }

    return {
        role: "assistant",
        content: reply,
        reasoning_details: assistantMessage.reasoning_details
    };
}

export default getOpenRouterResponse;