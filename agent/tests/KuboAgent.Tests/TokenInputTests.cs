using KuboAgent;
using Xunit;

namespace KuboAgent.Tests;

public class TokenInputTests
{
    // 43 caracteres base64url tras «kma_», como los emite la web.
    private const string Token = "kma_Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoaWp";

    [Fact]
    public void El_token_de_ejemplo_tiene_el_largo_que_emite_la_web()
    {
        Assert.Equal(TokenInput.Length, Token.Length);
        Assert.True(AgentConfig.IsValidToken(Token));
    }

    [Fact]
    public void Acepta_un_token_bien_pegado()
    {
        Assert.Null(TokenInput.Problem(Token));
    }

    [Fact]
    public void Reconoce_el_token_pegado_cuatro_veces()
    {
        // Lo que pasó en un servidor real: 188 caracteres, que la forma laxa sí aceptaba.
        var pasted = string.Concat(Enumerable.Repeat(Token, 4));
        Assert.Equal(188, pasted.Length);
        Assert.True(AgentConfig.IsValidToken(pasted));

        var problem = TokenInput.Problem(pasted);
        Assert.NotNull(problem);
        Assert.Contains("4 veces", problem);
        Assert.Contains("una sola vez", problem);
    }

    [Fact]
    public void Pide_pegar_si_no_llego_nada()
    {
        Assert.Contains("No se recibió nada", TokenInput.Problem(""));
    }

    [Fact]
    public void Distingue_el_token_de_una_sonda()
    {
        Assert.Contains("sonda", TokenInput.Problem("kmp_Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoaWp"));
    }

    [Theory]
    [InlineData("Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoaWpaaaa", "debe empezar con kma_")]
    [InlineData("kma_Zm9vYmFyYmF6cXV4MTIz", "se recibieron 24")]
    [InlineData("kma_Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoa j", "caracteres que no corresponden")]
    public void Explica_por_que_no_sirve(string text, string expected)
    {
        Assert.Contains(expected, TokenInput.Problem(text));
    }
}
