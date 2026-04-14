using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Board.Query.List;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    public class BoardController : ApiController
    {
        public BoardController(IMediator mediator) : base(mediator)
        {
        }

        [HttpGet]
        public async Task<IActionResult> GetList(Guid projectId, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(
                new ListBoardQuery(projectId),
                cancellationToken);

            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateBoardCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
    }
}