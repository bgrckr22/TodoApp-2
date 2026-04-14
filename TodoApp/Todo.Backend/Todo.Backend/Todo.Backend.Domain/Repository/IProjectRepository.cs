using GenericRepository;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Domain.Repositories
{
    public interface IProjectRepository : IRepository<Project>
    {
    }
}