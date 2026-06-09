using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Application.Features.UserFollow.Query.GetFollowers;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserFollow.Query.Suggestions;

public sealed record GetSuggestedUsersQuery() : IRequest<Result<List<UserFollowDto>>>;

internal sealed class GetSuggestedUsersQueryHandler(
    UserManager<AppUser> userManager,
    IUserFollowRepository followRepository,
    IUserContext userContext
) : IRequestHandler<GetSuggestedUsersQuery, Result<List<UserFollowDto>>>
{
    private const int SuggestionCount = 8;

    public async Task<Result<List<UserFollowDto>>> Handle(GetSuggestedUsersQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var excludedIds = (await followRepository
            .GetAll()
            .Where(f => f.FollowerId == callerId && f.IsActive)
            .Select(f => f.FollowingId)
            .ToListAsync(cancellationToken))
            .ToHashSet();
        excludedIds.Add(callerId);

        var candidates = await userManager.Users
            .Where(u => u.IsActive && !excludedIds.Contains(u.Id))
            .ToListAsync(cancellationToken);

        if (candidates.Count == 0)
            return Result<List<UserFollowDto>>.Succeed(new List<UserFollowDto>());

        var candidateIds = candidates.Select(u => u.Id).ToList();

        var followerCounts = await followRepository
            .GetAll()
            .Where(f => candidateIds.Contains(f.FollowingId) && f.IsActive)
            .GroupBy(f => f.FollowingId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, cancellationToken);

        // Most-followed candidates surface first — a simple "popular people" suggestion.
        var result = candidates
            .OrderByDescending(u => followerCounts.TryGetValue(u.Id, out var count) ? count : 0)
            .ThenBy(u => u.FullName)
            .Take(SuggestionCount)
            .Select(u => new UserFollowDto(u.Id, u.FullName, u.UserName ?? "", u.Email ?? "", false))
            .ToList();

        return Result<List<UserFollowDto>>.Succeed(result);
    }
}
