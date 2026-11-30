namespace KuboAgent;

/// <summary>
/// Revisa el token que se pega en el instalador antes de guardarlo. Es más estricta que
/// <see cref="AgentConfig.IsValidToken"/> (que se queda tolerante para no romper
/// configuraciones ya guardadas): exige el largo exacto que emite la web y reconoce el
/// error típico de pegarlo varias veces, porque la pantalla no muestra lo pegado.
/// </summary>
internal static class TokenInput
{
    public const string Prefix = AgentConfig.TokenPrefix;

    /// <summary>
    /// <c>kma_</c> + 32 bytes aleatorios en base64url sin relleno (43 caracteres): así lo emite
    /// <c>issueAgentToken</c> en <c>backend/src/modules/availability/availability-inventory.service.ts</c>.
    /// </summary>
    public const int Length = 47;

    /// <summary>Devuelve <c>null</c> si el texto sirve; si no, qué pasó, en palabras para quien instala.</summary>
    public static string? Problem(string text)
    {
        if (text.Length == 0)
        {
            return "No se recibió nada. Pegue el token (clic derecho o Ctrl+V) y pulse Enter.";
        }
        if (text.Length == Length && text.StartsWith(Prefix, StringComparison.Ordinal) && AgentConfig.IsValidToken(text))
        {
            return null;
        }

        var copies = Occurrences(text, Prefix);
        if (copies > 1)
        {
            return $"El token quedó pegado {copies} veces seguidas ({text.Length} caracteres; uno solo mide {Length}). Péguelo una sola vez.";
        }
        if (text.StartsWith("kmp_", StringComparison.Ordinal))
        {
            return "Ese es el token de una sonda (kmp_), no el de un agente. El del agente empieza con kma_ y se emite en Monitoreo > Sondas > Agentes.";
        }
        if (!text.StartsWith(Prefix, StringComparison.Ordinal))
        {
            return "Ese texto no es un token de agente: debe empezar con kma_.";
        }
        if (text.Length != Length)
        {
            return $"El token mide {Length} caracteres y se recibieron {text.Length}. Cópielo completo otra vez.";
        }
        return "El token tiene caracteres que no corresponden. Cópielo tal cual, sin espacios.";
    }

    private static int Occurrences(string text, string value)
    {
        var count = 0;
        for (var i = text.IndexOf(value, StringComparison.Ordinal); i >= 0; i = text.IndexOf(value, i + value.Length, StringComparison.Ordinal))
        {
            count++;
        }
        return count;
    }
}
