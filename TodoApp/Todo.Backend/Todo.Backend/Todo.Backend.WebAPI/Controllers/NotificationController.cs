using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Notification.Command.MarkAllRead;
using Todo.Backend.Application.Features.Notification.Command.MarkRead;
using Todo.Backend.Application.Features.Notification.Query.GetNotifications;
using Todo.Backend.Application.Features.Notification.Query.GetUnreadCount;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

public class NotificationController : ApiController
{
    public NotificationController(IMediator mediator) : base(mediator) { }

    [HttpGet]
    public async Task<IActionResult> GetList([FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        var res = await _mediator.Send(new GetNotificationsQuery(page, pageSize), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetUnreadCount(CancellationToken ct)
    {
        var res = await _mediator.Send(new GetUnreadNotificationCountQuery(), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> MarkRead(MarkNotificationReadCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> MarkAllRead(CancellationToken ct)
    {
        var res = await _mediator.Send(new MarkAllNotificationsReadCommand(), ct);
        return StatusCode(res.StatusCode, res);
    }
}
