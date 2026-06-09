using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.UserProfile.Query.GetActivity;

public sealed record GetUserActivityQuery(string Username) : IRequest<Result<List<ActivityDayDto>>>;

internal sealed class GetUserActivityQueryHandler(
    UserManager<AppUser> userManager,
    INodeRepository nodeRepository
) : IRequestHandler<GetUserActivityQuery, Result<List<ActivityDayDto>>>
{
    public async Task<Result<List<ActivityDayDto>>> Handle(GetUserActivityQuery request, CancellationToken cancellationToken)
    {
        var target = await userManager.Users
            .FirstOrDefaultAsync(u => u.UserName == request.Username && u.IsActive, cancellationToken);

        if (target is null)
            return Result<List<ActivityDayDto>>.Succeed(new List<ActivityDayDto>());

        var cutoff = DateTime.UtcNow.AddMonths(-6);

        var activityData = await nodeRepository
            .GetAll()
            .Where(n => n.IsActive &&
                        n.Board.Project.OwnerId == target.Id &&
                        n.CreatedDate >= cutoff)
            .GroupBy(n => n.CreatedDate.Date)
            .Select(g => new { Date = g.Key, Count = g.Count() })
            .OrderBy(x => x.Date)
            .ToListAsync(cancellationToken);

        var result = activityData
            .Select(x => new ActivityDayDto { Date = DateOnly.FromDateTime(x.Date), Count = x.Count })
            .ToList();

        return Result<List<ActivityDayDto>>.Succeed(result);
    }
}
