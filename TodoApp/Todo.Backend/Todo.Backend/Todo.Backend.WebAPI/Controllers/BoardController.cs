using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Board.Command.Delete;
using Todo.Backend.Application.Features.Board.Command.Update;
using Todo.Backend.Application.Features.Board.Query.GetBy;
using Todo.Backend.Application.Features.Board.Query.GetByLocation;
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

        [HttpPut]
        public async Task<IActionResult> Update(UpdateBoardCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpDelete]
        public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(new DeleteBoardCommand(id), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> GetBoardSpace(Guid boardId, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(
                new GetBoardSpaceQuery(boardId),
                cancellationToken);

            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> GetVisibleBoardSpace(
            Guid boardId,
            double offsetX,
            double offsetY,
            double viewportWidth,
            double viewportHeight,
            double zoomLevel,
            CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(
                new GetVisibleBoardSpaceQuery(
                    boardId,
                    offsetX,
                    offsetY,
                    viewportWidth,
                    viewportHeight,
                    zoomLevel),
                cancellationToken);

            return StatusCode(response.StatusCode, response);
        }
    }
}