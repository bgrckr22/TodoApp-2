using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.UserProfile.Query.GetMyTheme;

public sealed record UserThemeDto(string? ThemeId, bool? IsDark);

/// <summary>Returns the caller's saved theme preference (null fields → use client default).</summary>
public sealed record GetMyThemeQuery : IRequest<Result<UserThemeDto>>;

internal sealed class GetMyThemeQueryHandler(
    UserManager<AppUser> userManager,
    IUserContext userContext
) : IRequestHandler<GetMyThemeQuery, Result<UserThemeDto>>
{
    public async Task<Result<UserThemeDto>> Handle(GetMyThemeQuery request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByIdAsync(userContext.UserId.ToString());
        if (user is null)
            return Result<UserThemeDto>.Failure("Kullanıcı bulunamadı.");

        return Result<UserThemeDto>.Succeed(new UserThemeDto(user.ThemeId, user.IsDarkTheme));
    }
}
