using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Node.Command.Create;
using Todo.Backend.Application.Features.Node.Command.Delete;
using Todo.Backend.Application.Features.Node.Command.Move;
using Todo.Backend.Application.Features.Node.Command.Update;
using Todo.Backend.Application.Features.Node.Query.GetBounds;
using Todo.Backend.Application.Features.Node.Query.GetStats;
using Todo.Backend.Application.Features.Node.Query.GetContent;
using Todo.Backend.Application.Features.Node.Query.List;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    public class NodeController : ApiController
    {
        public NodeController(IMediator mediator) : base(mediator)
        {
        }

        [HttpGet]
        public async Task<IActionResult> GetList(Guid boardId, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(
                new ListNodeQuery(boardId),
                cancellationToken);

            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateNodeCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateLayout(
            [FromBody] UpdateNodeLayoutCommand request,
            CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateContent(
            [FromBody] UpdateNodeContentCommand request,
            CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Move(MoveNodeCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
        [HttpPost]
        public async Task<IActionResult> Delete(
         [FromBody] DeleteNodeCommand request,
         CancellationToken cancellationToken)
            {
                var response = await _mediator.Send(request, cancellationToken);
                return StatusCode(response.StatusCode, response);
            }

        [HttpGet]
        public async Task<IActionResult> GetStats([FromQuery] Guid boardId, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(new GetNodeStatsQuery(boardId), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> GetBounds([FromQuery] Guid boardId, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(new GetNodeBoundsQuery(boardId), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        /// <summary>
        /// Returns only the Content field of a node — used for lazy-loading
        /// large Upload/Drawing blobs after the initial board render.
        /// </summary>
        [HttpGet]
        public async Task<IActionResult> GetNodeContent([FromQuery] Guid id, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(new GetNodeContentQuery(id), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
    }
}