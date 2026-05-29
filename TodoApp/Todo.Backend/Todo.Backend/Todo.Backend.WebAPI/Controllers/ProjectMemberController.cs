using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.ProjectMember.Command.Accept;
using Todo.Backend.Application.Features.ProjectMember.Command.Decline;
using Todo.Backend.Application.Features.ProjectMember.Command.Invite;
using Todo.Backend.Application.Features.ProjectMember.Command.Remove;
using Todo.Backend.Application.Features.ProjectMember.Command.UpdateRole;
using Todo.Backend.Application.Features.ProjectMember.Query.GetMembers;
using Todo.Backend.Application.Features.ProjectMember.Query.GetMyInvitations;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

public class ProjectMemberController : ApiController
{
    public ProjectMemberController(IMediator mediator) : base(mediator) { }

    [HttpPost]
    public async Task<IActionResult> Invite(InviteProjectMemberCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Accept(AcceptInvitationCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Decline(DeclineInvitationCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Remove(RemoveProjectMemberCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> UpdateRole(UpdateMemberRoleCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetMembers([FromQuery] Guid projectId, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetProjectMembersQuery(projectId), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetMyInvitations(CancellationToken ct)
    {
        var res = await _mediator.Send(new GetMyInvitationsQuery(), ct);
        return StatusCode(res.StatusCode, res);
    }
}
