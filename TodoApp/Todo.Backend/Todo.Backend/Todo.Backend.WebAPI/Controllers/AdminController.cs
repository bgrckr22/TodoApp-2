using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Admin.Command.UpdateBoard;
using Todo.Backend.Application.Features.Admin.Command.UpdateProject;
using Todo.Backend.Application.Features.Admin.Command.UpdateUserRole;
using Todo.Backend.Application.Features.Admin.Command.UpdateUserStatus;
using Todo.Backend.Application.Features.Admin.Query.GetBoards;
using Todo.Backend.Application.Features.Admin.Query.GetProjects;
using Todo.Backend.Application.Features.Admin.Query.GetUsers;
using Todo.Backend.Domain.Constants;
using Todo.Backend.Domain.Enums;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    [Authorize(Roles = Roles.Admin)]
    public class AdminController : ApiController
    {
        public AdminController(IMediator mediator) : base(mediator)
        {
        }

        [HttpGet]
        public async Task<IActionResult> GetUsers(
            [FromQuery] string? search, [FromQuery] string? role, [FromQuery] bool? isActive,
            [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken cancellationToken = default)
        {
            var response = await _mediator.Send(new GetUsersQuery(search, role, isActive, page, pageSize), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateUserRole(UpdateUserRoleCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateUserStatus(UpdateUserStatusCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> GetProjects(
            [FromQuery] string? search, [FromQuery] ProjectVisibility? visibility, [FromQuery] bool? isActive,
            [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken cancellationToken = default)
        {
            var response = await _mediator.Send(new GetAdminProjectsQuery(search, visibility, isActive, page, pageSize), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateProject(UpdateAdminProjectCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> GetBoards(
            [FromQuery] string? search, [FromQuery] Guid? projectId, [FromQuery] bool? isActive,
            [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken cancellationToken = default)
        {
            var response = await _mediator.Send(new GetAdminBoardsQuery(search, projectId, isActive, page, pageSize), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateBoard(UpdateAdminBoardCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
    }
}
