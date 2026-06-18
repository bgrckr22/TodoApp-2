using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.UserProfile.Command.UpdateTheme;

/// <summary>Persists the caller's UI theme preference on their account.</summary>
public sealed record UpdateThemeCommand(string? ThemeId, bool IsDark) : IRequest<Result<string>>;

internal sealed class UpdateThemeCommandHandler(
    UserManager<AppUser> userManager,
    IUserContext userContext
) : IRequestHandler<UpdateThemeCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UpdateThemeCommand request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByIdAsync(userContext.UserId.ToString());
        if (user is null)
            return Result<string>.Failure("Kullanıcı bulunamadı.");

        user.ThemeId = request.ThemeId;
        user.IsDarkTheme = request.IsDark;

        var result = await userManager.UpdateAsync(user);
        if (!result.Succeeded)
            return Result<string>.Failure(string.Join(", ", result.Errors.Select(e => e.Description)));

        return Result<string>.Succeed("Tema kaydedildi.");
    }
}
