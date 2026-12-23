import "dotenv/config";

const getOpenRouterResponse = async(messages) => {
    if (!process.env.OPENROUTER_API_KEY) {
        throw new Error("OPENROUTER_API_KEY is not configured");
    }

    const options = {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`
        },
        body: JSON.stringify({
            model: process.env.OPENROUTER_MODEL || "~recursive/flint-latest:free",
            messages,
            reasoning: { enabled: true }
        })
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