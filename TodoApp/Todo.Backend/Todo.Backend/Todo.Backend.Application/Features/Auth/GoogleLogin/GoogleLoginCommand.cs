using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using System.Net.Http;
using System.Net.Http.Json;
using Todo.Backend.Application.Features.Auth.Login;
using Todo.Backend.Application.Services;
using Todo.Backend.Domain.Constants;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Auth.GoogleLogin;

public sealed record GoogleLoginCommand(string Credential) : IRequest<Result<LoginCommandResponse>>;

internal sealed class GoogleLoginCommandHandler(
    UserManager<AppUser> userManager,
    IJwtProvider jwtProvider,
    IConfiguration configuration
) : IRequestHandler<GoogleLoginCommand, Result<LoginCommandResponse>>
{
    public async Task<Result<LoginCommandResponse>> Handle(
        GoogleLoginCommand request, CancellationToken cancellationToken)
    {
        // ── 1. Verify the Google ID token ──────────────────────────────
        GoogleTokenInfo? info;
        try
        {
            using var http = new HttpClient();
            var url = $"https://oauth2.googleapis.com/tokeninfo?id_token={request.Credential}";
            info = await http.GetFromJsonAsync<GoogleTokenInfo>(url, cancellationToken);
        }
        catch
        {
            return Result<LoginCommandResponse>.Failure("Invalid Google credential.");
        }

        if (info is null || string.IsNullOrEmpty(info.Email))
            return Result<LoginCommandResponse>.Failure("Could not verify Google credential.");

        // Optional: verify audience matches our Client ID
        var clientId = configuration["Google:ClientId"] ?? "";
        if (!string.IsNullOrEmpty(clientId)
            && clientId != "YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com"
            && info.Aud != clientId)
            return Result<LoginCommandResponse>.Failure("Token audience mismatch.");

        // ── 2. Find or create user ─────────────────────────────────────
        var user = await userManager.FindByEmailAsync(info.Email);

        if (user is null)
        {
            var baseUsername = info.Email.Split('@')[0]
                .Replace(".", "_").Replace("+", "_");
            var username = baseUsername;
            var suffix   = 1;
            while (await userManager.FindByNameAsync(username) is not null)
                username = $"{baseUsername}{suffix++}";

            var parts = (info.Name ?? info.Email.Split('@')[0]).Split(' ', 2);
            user = new AppUser
            {
                Id             = Guid.NewGuid(),
                UserName       = username,
                NormalizedUserName = username.ToUpperInvariant(),
                Email          = info.Email,
                NormalizedEmail = info.Email.ToUpperInvariant(),
                EmailConfirmed = true,
                FirstName      = parts[0],
                LastName       = parts.Length > 1 ? parts[1] : "",
                IsActive       = true,
            };

            var created = await userManager.CreateAsync(user);
            if (!created.Succeeded)
                return Result<LoginCommandResponse>.Failure(
                    string.Join(", ", created.Errors.Select(e => e.Description)));

            await userManager.AddToRoleAsync(user, Roles.User);
        }

        if (!user.IsActive)
            return Result<LoginCommandResponse>.Failure("Account is disabled.");

        // ── 3. Issue our JWT ───────────────────────────────────────────
        var tokenResponse = await jwtProvider.CreateToken(user);
        return Result<LoginCommandResponse>.Succeed(tokenResponse);
    }
}

/// <summary>Minimal Google tokeninfo response fields.</summary>
internal sealed record GoogleTokenInfo(
    string? Sub,
    string? Email,
    string? Name,
    string? Picture,
    string? Aud,
    string? Iss
);
