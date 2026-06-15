using MediatR;
using Microsoft.AspNetCore.Identity;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.UserProfile.Command.Update;

public sealed record UpdateUserProfileCommand(
    string? Bio,
    string? Location,
    string? Tags,
    string? CoverImageUrl,
    string? AvatarUrl,
    string? FirstName,
    string? LastName
) : IRequest<Result<string>>;

internal sealed class UpdateUserProfileCommandHandler(
    UserManager<AppUser> userManager,
    IUserContext userContext
) : IRequestHandler<UpdateUserProfileCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UpdateUserProfileCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var user = await userManager.FindByIdAsync(callerId.ToString());
        if (user is null)
            return Result<string>.Failure("Kullanıcı bulunamadı.");

        user.Bio = request.Bio;
        user.Location = request.Location;
        user.ProfileTags = request.Tags;
        if (request.CoverImageUrl is not null) user.CoverImageUrl = request.CoverImageUrl;
        if (request.AvatarUrl is not null) user.AvatarUrl = request.AvatarUrl;
        if (!string.IsNullOrWhiteSpace(request.FirstName)) user.FirstName = request.FirstName.Trim();
        if (!string.IsNullOrWhiteSpace(request.LastName)) user.LastName = request.LastName.Trim();

        var result = await userManager.UpdateAsync(user);
        if (!result.Succeeded)
            return Result<string>.Failure(string.Join(", ", result.Errors.Select(e => e.Description)));

        return Result<string>.Succeed("Profil güncellendi.");
    }
}
