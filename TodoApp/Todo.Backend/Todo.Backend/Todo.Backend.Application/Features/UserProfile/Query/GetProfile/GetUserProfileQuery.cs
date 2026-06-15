using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserProfile.Query.GetProfile;

public sealed record GetUserProfileQuery(string Username) : IRequest<Result<UserProfileDto>>;

internal sealed class GetUserProfileQueryHandler(
    UserManager<AppUser> userManager,
    IProjectRepository projectRepository,
    IUserFollowRepository followRepository,
    IProjectStarRepository starRepository,
    IUserContext userContext
) : IRequestHandler<GetUserProfileQuery, Result<UserProfileDto>>
{
    public async Task<Result<UserProfileDto>> Handle(GetUserProfileQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var target = await userManager.Users
            .FirstOrDefaultAsync(u => u.UserName == request.Username && u.IsActive, cancellationToken);

        if (target is null)
            return Result<UserProfileDto>.Failure("Kullanıcı bulunamadı.");

        var isFollowedByMe = callerId != Guid.Empty && callerId != target.Id &&
            await followRepository.AnyAsync(
                f => f.FollowerId == callerId && f.FollowingId == target.Id && f.IsActive, cancellationToken);

        var isFollowingMe = callerId != Guid.Empty && callerId != target.Id &&
            await followRepository.AnyAsync(
                f => f.FollowerId == target.Id && f.FollowingId == callerId && f.IsActive, cancellationToken);

        var isFriend = isFollowedByMe && isFollowingMe;

        var projects = await projectRepository
            .GetAll()
            .Include(p => p.Boards!.Where(b => b.IsActive))
            .Where(p => p.IsActive && p.OwnerId == target.Id &&
                (p.Visibility == ProjectVisibility.Public ||
                 (p.Visibility == ProjectVisibility.FriendsOnly && isFriend)))
            .ToListAsync(cancellationToken);

        var boardCount = projects.Sum(p => p.Boards?.Count ?? 0);

        var totalStars = await starRepository
            .GetAll()
            .CountAsync(s => s.IsActive && s.Project.OwnerId == target.Id, cancellationToken);

        var followerCount = await followRepository.GetAll()
            .CountAsync(f => f.FollowingId == target.Id && f.IsActive, cancellationToken);

        var followingCount = await followRepository.GetAll()
            .CountAsync(f => f.FollowerId == target.Id && f.IsActive, cancellationToken);

        var tags = string.IsNullOrWhiteSpace(target.ProfileTags)
            ? new List<string>()
            : target.ProfileTags.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();

        var dto = new UserProfileDto
        {
            Id = target.Id,
            UserName = target.UserName ?? string.Empty,
            FullName = target.FullName,
            FirstName = target.FirstName,
            LastName = target.LastName,
            Bio = target.Bio,
            Location = target.Location,
            Tags = tags,
            AvatarUrl = target.AvatarUrl,
            CoverImageUrl = target.CoverImageUrl,
            CreatedDate = DateTime.UtcNow,
            ProjectCount = projects.Count,
            BoardCount = boardCount,
            TotalStarsReceived = totalStars,
            FollowerCount = followerCount,
            FollowingCount = followingCount,
            IsOwnProfile = callerId == target.Id,
            IsFollowedByMe = isFollowedByMe,
            IsFollowingMe = isFollowingMe,
        };

        return Result<UserProfileDto>.Succeed(dto);
    }
}
