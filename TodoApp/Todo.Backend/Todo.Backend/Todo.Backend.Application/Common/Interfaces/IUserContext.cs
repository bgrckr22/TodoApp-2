namespace Todo.Backend.Application.Common.Interfaces;

public interface IUserContext
{
    Guid UserId { get; }
    bool IsAdmin { get; }
}