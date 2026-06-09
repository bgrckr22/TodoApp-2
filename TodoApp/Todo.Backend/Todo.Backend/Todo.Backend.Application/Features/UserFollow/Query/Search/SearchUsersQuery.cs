using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Application.Features.UserFollow.Query.GetFollowers;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserFollow.Query.Search;

public sealed record SearchUsersQuery(string? Search) : IRequest<Result<List<UserFollowDto>>>;

internal sealed class SearchUsersQueryHandler(
    UserManager<AppUser> userManager,
    IUserFollowRepository followRepository,
    IUserContext userContext
) : IRequestHandler<SearchUsersQuery, Result<List<UserFollowDto>>>
{
    public async Task<Result<List<UserFollowDto>>> Handle(SearchUsersQuery request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;
        var term = request.Search?.Trim() ?? string.Empty;

        if (term.Length < 2)
            return Result<List<UserFollowDto>>.Succeed(new List<UserFollowDto>());

        var matches = await userManager.Users
            .Where(u => u.IsActive && u.Id != callerId &&
                (u.FirstName.Contains(term)
                 || u.LastName.Contains(term)
                 || (u.FirstName + " " + u.LastName).Contains(term)
                 || (u.UserName != null && u.UserName.Contains(term))))
            .Take(20)
            .ToListAsync(cancellationToken);

        var myFollowingIds = (await followRepository
            .GetAll()
            .Where(f => f.FollowerId == callerId && f.IsActive)
            .Select(f => f.FollowingId)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        var result = matches
            .Select(u => new UserFollowDto(u.Id, u.FullName, u.UserName ?? "", u.Email ?? "", myFollowingIds.Contains(u.Id)))
            .ToList();

        return Result<List<UserFollowDto>>.Succeed(result);
    }
}
