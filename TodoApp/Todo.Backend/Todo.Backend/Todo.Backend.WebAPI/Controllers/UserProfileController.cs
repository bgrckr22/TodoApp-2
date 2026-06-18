using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.UserProfile.Command.Update;
using Todo.Backend.Application.Features.UserProfile.Command.UpdateTheme;
using Todo.Backend.Application.Features.UserProfile.Query.GetActivity;
using Todo.Backend.Application.Features.UserProfile.Query.GetMyTheme;
using Todo.Backend.Application.Features.UserProfile.Query.GetProfile;
using Todo.Backend.Application.Features.UserProfile.Query.GetProjects;
using Todo.Backend.Application.Features.UserProfile.Query.GetStarredProjects;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

public class UserProfileController : ApiController
{
    public UserProfileController(IMediator mediator) : base(mediator) { }

    [HttpGet]
    public async Task<IActionResult> GetProfile([FromQuery] string username, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetUserProfileQuery(username), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetProjects([FromQuery] string username, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetUserProjectsQuery(username), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetActivity([FromQuery] string username, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetUserActivityQuery(username), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetStarredProjects([FromQuery] string username, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetUserStarredProjectsQuery(username), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Update(UpdateUserProfileCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetMyTheme(CancellationToken ct)
    {
        var res = await _mediator.Send(new GetMyThemeQuery(), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> UpdateTheme(UpdateThemeCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }
}
