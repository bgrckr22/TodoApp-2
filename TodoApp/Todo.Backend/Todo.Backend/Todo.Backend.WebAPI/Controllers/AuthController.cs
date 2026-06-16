using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Auth.ConfirmEmail;
using Todo.Backend.Application.Features.Auth.Create;
using Todo.Backend.Application.Features.Auth.ForgotPassword;
using Todo.Backend.Application.Features.Auth.GoogleLogin;
using Todo.Backend.Application.Features.Auth.Login;
using Todo.Backend.Application.Features.Auth.ResetPassword;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

[AllowAnonymous]
public sealed class AuthController : ApiController
{
    public AuthController(IMediator mediator) : base(mediator) { }

    [HttpPost]
    public async Task<IActionResult> Login(LoginCommand request, CancellationToken cancellationToken)
    {
        var response = await _mediator.Send(request, cancellationToken);
        return StatusCode(response.StatusCode, response);
    }

    [HttpPost]
    public async Task<IActionResult> Register(CreateUserCommand request, CancellationToken cancellationToken)
    {
        var response = await _mediator.Send(request, cancellationToken);
        return StatusCode(response.StatusCode, response);
    }

    [HttpPost]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordCommand request, CancellationToken cancellationToken)
    {
        var response = await _mediator.Send(request, cancellationToken);
        return StatusCode(response.StatusCode, response);
    }

    [HttpPost]
    public async Task<IActionResult> ResetPassword(ResetPasswordCommand request, CancellationToken cancellationToken)
    {
        var response = await _mediator.Send(request, cancellationToken);
        return StatusCode(response.StatusCode, response);
    }

    [HttpPost]
    public async Task<IActionResult> ConfirmEmail(ConfirmEmailCommand request, CancellationToken cancellationToken)
    {
        var response = await _mediator.Send(request, cancellationToken);
        return StatusCode(response.StatusCode, response);
    }

    /// <summary>
    /// Verifies a Google ID token (credential) and returns our own JWT.
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> GoogleLogin(
        [FromBody] GoogleLoginRequest request, CancellationToken cancellationToken)
    {
        var response = await _mediator.Send(
            new GoogleLoginCommand(request.Credential), cancellationToken);
        return StatusCode(response.StatusCode, response);
    }
}

public sealed record GoogleLoginRequest(string Credential);
