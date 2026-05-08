using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Domain.Dtos
{
    public sealed class TodoItemDto
    {
        public Guid Id { get; set; }

        public Guid NodeId { get; set; }

        public string Text { get; set; } = default!;

        public bool IsCompleted { get; set; }

        public int OrderIndex { get; set; }
    }
}
