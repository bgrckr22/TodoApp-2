using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.BoardViewport.Command.Update;
using Todo.Backend.Application.Features.BoardViewport.Query.GetBy;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    public class BoardViewportController : ApiController
    {
        public BoardViewportController(IMediator mediator) : base(mediator)
        {
        }
        [HttpPost]
        public async Task<IActionResult> UpdateViewport(UpdateBoardViewportCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
        [HttpGet]
        public async Task<IActionResult> GetViewport([FromQuery] GetBoardViewportQuery request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
        [HttpPost]
        public async Task<IActionResult> GetVisibleNodes([FromBody] GetVisibleNodesQuery request,CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
        [HttpPost]
        public async Task<IActionResult> GetVisibleCanvas([FromBody] GetVisibleCanvasQuery request,CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
    }
}