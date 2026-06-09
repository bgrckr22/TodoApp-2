using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.UserFollow.Command.Follow;
using Todo.Backend.Application.Features.UserFollow.Command.Unfollow;
using Todo.Backend.Application.Features.UserFollow.Query.GetFollowers;
using Todo.Backend.Application.Features.UserFollow.Query.GetFollowing;
using Todo.Backend.Application.Features.UserFollow.Query.GetStats;
using Todo.Backend.Application.Features.UserFollow.Query.Search;
using Todo.Backend.Application.Features.UserFollow.Query.Suggestions;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

public class UserFollowController : ApiController
{
    public UserFollowController(IMediator mediator) : base(mediator) { }

    [HttpPost]
    public async Task<IActionResult> Follow(FollowUserCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Unfollow(UnfollowUserCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetFollowers([FromQuery] Guid userId, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetFollowersQuery(userId), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetFollowing([FromQuery] Guid userId, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetFollowingQuery(userId), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetStats([FromQuery] Guid userId, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetFollowStatsQuery(userId), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> Search([FromQuery] string? search, CancellationToken ct)
    {
        var res = await _mediator.Send(new SearchUsersQuery(search), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetSuggestions(CancellationToken ct)
    {
        var res = await _mediator.Send(new GetSuggestedUsersQuery(), ct);
        return StatusCode(res.StatusCode, res);
    }
}
